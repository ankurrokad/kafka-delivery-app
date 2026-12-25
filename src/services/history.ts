import type { EventBus } from '../bus/types.js';
import type { LatLng } from '../events/types.js';

export interface RoutePoint extends LatLng {
  occurredAt: string;
}

export interface History {
  /** Points in time order, or undefined for an unknown order. */
  getRoute(orderId: string): RoutePoint[] | undefined;
}

interface OrderWindow {
  driverId: string;
  assignedAt: string;
  deliveredAt?: string;
}

/**
 * Keeps every driver's points and each order's time window, and matches them
 * when asked. This way the arrival order across topics does not matter.
 */
export async function startHistory(bus: EventBus): Promise<History> {
  const orders = new Map<string, OrderWindow>();
  const pointsByDriver = new Map<string, RoutePoint[]>();

  await bus.subscribe('order-events', 'history', async (event) => {
    if (event.type === 'OrderAssigned') {
      orders.set(event.orderId, { driverId: event.driverId, assignedAt: event.occurredAt });
    } else if (event.type === 'OrderDelivered') {
      const order = orders.get(event.orderId);
      if (order) order.deliveredAt = event.occurredAt;
    }
  });

  await bus.subscribe('driver-locations', 'history', async ({ driverId, lat, lng, occurredAt }) => {
    const points = pointsByDriver.get(driverId) ?? [];
    points.push({ lat, lng, occurredAt });
    pointsByDriver.set(driverId, points);
  });

  return {
    getRoute(orderId) {
      const order = orders.get(orderId);
      if (!order) return undefined;
      return (pointsByDriver.get(order.driverId) ?? []).filter(
        (point) =>
          point.occurredAt >= order.assignedAt &&
          (order.deliveredAt === undefined || point.occurredAt <= order.deliveredAt),
      );
    },
  };
}
