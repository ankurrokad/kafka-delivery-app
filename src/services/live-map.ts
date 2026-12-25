import type { EventBus } from '../bus/types.js';
import type { DriverLocation, Notification, OrderEvent } from '../events/types.js';

export type LiveEvent = DriverLocation | OrderEvent | Notification;

export interface LiveMap {
  /**
   * Sends the state of active orders, then every new event.
   * Returns a function that stops the stream.
   */
  connect(send: (event: LiveEvent) => void): () => void;
}

export async function startLiveMap(bus: EventBus): Promise<LiveMap> {
  const clients = new Set<(event: LiveEvent) => void>();
  // So that a browser opened mid-delivery still sees restaurants and customers.
  const activeOrders = new Map<string, LiveEvent[]>();

  const broadcast = (event: LiveEvent) => {
    for (const send of clients) send(event);
  };

  await bus.subscribe('order-events', 'live-map', async (event) => {
    if (event.type === 'OrderAssigned') {
      // A driver carries one order. Drop an earlier one that never finished, such as one abandoned
      // by a run that could not restore it.
      for (const [orderId, [first]] of activeOrders) {
        if (first?.type === 'OrderAssigned' && first.driverId === event.driverId) {
          activeOrders.delete(orderId);
        }
      }
      activeOrders.set(event.orderId, [event]);
    } else if (event.type === 'OrderPickedUp') activeOrders.get(event.orderId)?.push(event);
    else activeOrders.delete(event.orderId);
    broadcast(event);
  });

  await bus.subscribe('driver-locations', 'live-map', async (event) => broadcast(event));

  await bus.subscribe('notifications', 'live-map', async (event) => {
    if (event.type === 'DriverNearby') activeOrders.get(event.orderId)?.push(event);
    broadcast(event);
  });

  return {
    connect(send) {
      for (const events of activeOrders.values()) events.forEach(send);
      clients.add(send);
      return () => clients.delete(send);
    },
  };
}
