import type { EventBus } from '../bus/types.js';
import { createEvent } from '../events/create.js';
import type { DriverLocation, LatLng } from '../events/types.js';
import { distanceMeters, metersPerSecond } from '../geo.js';

interface ActiveOrder {
  orderId: string;
  restaurant: LatLng;
  customer: LatLng;
  speedKmh: number;
  pickedUp: boolean;
}

export async function startEta(bus: EventBus): Promise<void> {
  const ordersByDriver = new Map<string, ActiveOrder>();

  async function publishEta(order: ActiveOrder, location: DriverLocation) {
    const meters = order.pickedUp
      ? distanceMeters(location, order.customer)
      : distanceMeters(location, order.restaurant) +
        distanceMeters(order.restaurant, order.customer);

    await bus.publish(
      'notifications',
      order.orderId,
      createEvent('EtaUpdated', {
        orderId: order.orderId,
        etaSeconds: Math.round(meters / metersPerSecond(order.speedKmh)),
      }),
    );
  }

  bus.onReassign('eta', () => ordersByDriver.clear());

  await bus.subscribe('order-events', 'eta', async (event) => {
    if (event.type === 'OrderAssigned') {
      const { orderId, restaurant, customer, speedKmh } = event;
      ordersByDriver.set(event.driverId, { orderId, restaurant, customer, speedKmh, pickedUp: false });
      return;
    }

    const order = ordersByDriver.get(event.driverId);
    if (order?.orderId !== event.orderId) return;
    if (event.type === 'OrderPickedUp') order.pickedUp = true;
    else ordersByDriver.delete(event.driverId);
  });

  // A location with no known order is skipped; the next one gets an ETA.
  await bus.subscribe('driver-locations', 'eta', async (location, _key, delivery) => {
    if (delivery?.replay) return; // its ETA was published the first time
    const order = ordersByDriver.get(location.driverId);
    if (order) await publishEta(order, location);
  });
}
