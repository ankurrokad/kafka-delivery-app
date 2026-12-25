import { randomUUID } from 'node:crypto';
import { inArea, randomPointAnywhere } from '../area.js';
import type { EventBus } from '../bus/types.js';
import { createEvent } from '../events/create.js';
import type { LatLng } from '../events/types.js';
import { deliverySeconds, distanceMeters, metersPerSecond } from '../geo.js';

interface Driver {
  driverId: string;
  position: LatLng;
  orderId?: string;
  restaurant: LatLng;
  customer: LatLng;
  pickedUp: boolean;
  speedKmh: number;
}

/** A random point between minMeters and maxMeters away from `from`. */
function randomPoint(from: LatLng, minMeters: number, maxMeters: number): LatLng {
  const meters = minMeters + Math.random() * (maxMeters - minMeters);
  const bearing = Math.random() * 2 * Math.PI;
  const metersPerDegree = 111_320;
  return {
    lat: from.lat + (meters * Math.cos(bearing)) / metersPerDegree,
    lng:
      from.lng +
      (meters * Math.sin(bearing)) / (metersPerDegree * Math.cos((from.lat * Math.PI) / 180)),
  };
}

/** Like randomPoint, but never outside the delivery area. `from` must be inside it. */
function randomPointInArea(from: LatLng, minMeters: number, maxMeters: number): LatLng {
  let point = randomPoint(from, minMeters, maxMeters);
  while (!inArea(point)) {
    point = randomPoint(from, minMeters, maxMeters);
  }
  return point;
}

function moveTowards(from: LatLng, to: LatLng, meters: number): LatLng {
  const total = distanceMeters(from, to);
  if (total <= meters) return { ...to };
  const share = meters / total;
  return {
    lat: from.lat + (to.lat - from.lat) * share,
    lng: from.lng + (to.lng - from.lng) * share,
  };
}

const samePoint = (a: LatLng, b: LatLng) => a.lat === b.lat && a.lng === b.lng;

export function startSimulator(
  bus: EventBus,
  { driverCount, tickMs }: { driverCount: number; tickMs: number },
): () => void {
  const drivers: Driver[] = Array.from({ length: driverCount }, (_, index) => {
    const position = randomPointAnywhere();
    return {
      driverId: `driver-${index + 1}`,
      position,
      restaurant: position,
      customer: position,
      pickedUp: false,
      speedKmh: 0, // set with each order
    };
  });

  const publishLocation = ({ driverId, position }: Driver) =>
    bus.publish('driver-locations', driverId, createEvent('DriverLocation', { driverId, ...position }));

  async function assignOrder(driver: Driver) {
    const orderId = `order-${randomUUID().slice(0, 8)}`;
    driver.orderId = orderId;
    driver.restaurant = randomPointInArea(driver.position, 200, 500);
    driver.customer = randomPointInArea(driver.restaurant, 600, 40_000);
    driver.pickedUp = false;
    const meters =
      distanceMeters(driver.position, driver.restaurant) +
      distanceMeters(driver.restaurant, driver.customer);
    driver.speedKmh = (meters / deliverySeconds(meters)) * 3.6;
    const { driverId, restaurant, customer, speedKmh } = driver;
    await bus.publish(
      'order-events',
      orderId,
      createEvent('OrderAssigned', { orderId, driverId, restaurant, customer, speedKmh }),
    );
  }

  async function step(driver: Driver) {
    if (!driver.orderId) {
      await assignOrder(driver);
      await publishLocation(driver);
      return;
    }

    const { orderId, driverId } = driver;
    const target = driver.pickedUp ? driver.customer : driver.restaurant;
    driver.position = moveTowards(
      driver.position,
      target,
      (metersPerSecond(driver.speedKmh) * tickMs) / 1000,
    );
    await publishLocation(driver);
    if (!samePoint(driver.position, target)) return;

    if (!driver.pickedUp) {
      driver.pickedUp = true;
      await bus.publish('order-events', orderId, createEvent('OrderPickedUp', { orderId, driverId }));
    } else {
      driver.orderId = undefined; // the next tick assigns a new order
      await bus.publish('order-events', orderId, createEvent('OrderDelivered', { orderId, driverId }));
    }
  }

  const tick = () => {
    for (const driver of drivers) {
      step(driver).catch((error: unknown) => console.error('Simulator step failed', error));
    }
  };

  tick();
  const timer = setInterval(tick, tickMs);
  return () => clearInterval(timer);
}
