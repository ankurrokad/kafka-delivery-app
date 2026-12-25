import { InMemoryBus } from '../src/bus/in-memory-bus.js';
import { createEvent } from '../src/events/create.js';
import type { LatLng, Notification } from '../src/events/types.js';
import { flush } from './helpers.js';

export const restaurant: LatLng = { lat: 51.5, lng: -0.1 };
/** About 2 km north of the restaurant. */
export const customer: LatLng = { lat: 51.518, lng: -0.1 };
/** About 300 m short of the customer. */
export const near: LatLng = { lat: 51.5153, lng: -0.1 };

export async function setup(start: (bus: InMemoryBus) => Promise<unknown>) {
  const bus = new InMemoryBus();
  const notifications: Notification[] = [];
  await start(bus);
  await bus.subscribe('notifications', 'test', async (event) => {
    notifications.push(event);
  });
  const ids = { orderId: 'o1', driverId: 'd1' };

  return {
    notifications,
    async assign() {
      await bus.publish('order-events', 'o1', createEvent('OrderAssigned', { ...ids, restaurant, customer, speedKmh: 25 }));
      await flush();
    },
    async pickUp() {
      await bus.publish('order-events', 'o1', createEvent('OrderPickedUp', ids));
      await flush();
    },
    async deliver() {
      await bus.publish('order-events', 'o1', createEvent('OrderDelivered', ids));
      await flush();
    },
    async moveTo(position: LatLng) {
      await bus.publish('driver-locations', 'd1', createEvent('DriverLocation', { driverId: 'd1', ...position }));
      await flush();
    },
  };
}
