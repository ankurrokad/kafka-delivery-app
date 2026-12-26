import type { EventBus } from '../bus/types.js';
import { createEvent } from '../events/create.js';
import type { DriverLocation, LatLng } from '../events/types.js';
import { distanceMeters } from '../geo.js';

export const NEARBY_METERS = 500;

interface ActiveOrder {
  orderId: string;
  customer: LatLng;
  assignedAt: string;
  pickedUp: boolean;
  notified: boolean;
}

export async function startGeofence(bus: EventBus): Promise<void> {
  const ordersByDriver = new Map<string, ActiveOrder>();
  const latestLocations = new Map<string, DriverLocation>();

  async function check(driverId: string, replay = false) {
    const order = ordersByDriver.get(driverId);
    const location = latestLocations.get(driverId);
    if (!order || !location || !order.pickedUp || order.notified) return;
    // A location from before this order says nothing about it.
    if (location.occurredAt < order.assignedAt) return;

    const meters = distanceMeters(location, order.customer);
    if (meters > NEARBY_METERS) return;

    order.notified = true;
    if (replay) return; // the customer was told the first time
    await bus.publish(
      'notifications',
      order.orderId,
      createEvent('DriverNearby', {
        orderId: order.orderId,
        driverId,
        distanceMeters: Math.round(meters),
      }),
    );
  }

  bus.onReassign('geofence', () => {
    ordersByDriver.clear();
    latestLocations.clear();
  });

  await bus.subscribe('order-events', 'geofence', async (event, _key, delivery) => {
    if (event.type === 'OrderAssigned') {
      ordersByDriver.set(event.driverId, {
        orderId: event.orderId,
        customer: event.customer,
        assignedAt: event.occurredAt,
        pickedUp: false,
        notified: false,
      });
      return;
    }

    const order = ordersByDriver.get(event.driverId);
    if (order?.orderId !== event.orderId) return;
    if (event.type === 'OrderPickedUp') {
      order.pickedUp = true;
      await check(event.driverId, delivery?.replay);
    } else {
      ordersByDriver.delete(event.driverId);
    }
  });

  await bus.subscribe('driver-locations', 'geofence', async (location, _key, delivery) => {
    latestLocations.set(location.driverId, location);
    await check(location.driverId, delivery?.replay);
  });
}
