export interface LatLng {
  lat: number;
  lng: number;
}

interface BaseEvent<Type extends string> {
  eventId: string;
  type: Type;
  /** ISO 8601 */
  occurredAt: string;
}

export interface DriverLocation extends BaseEvent<'DriverLocation'>, LatLng {
  driverId: string;
}

export interface OrderAssigned extends BaseEvent<'OrderAssigned'> {
  orderId: string;
  driverId: string;
  restaurant: LatLng;
  customer: LatLng;
  /** The driver's speed for this order. */
  speedKmh: number;
}

export interface OrderPickedUp extends BaseEvent<'OrderPickedUp'> {
  orderId: string;
  driverId: string;
}

export interface OrderDelivered extends BaseEvent<'OrderDelivered'> {
  orderId: string;
  driverId: string;
}

export interface EtaUpdated extends BaseEvent<'EtaUpdated'> {
  orderId: string;
  etaSeconds: number;
}

export interface DriverNearby extends BaseEvent<'DriverNearby'> {
  orderId: string;
  driverId: string;
  distanceMeters: number;
}

export type OrderEvent = OrderAssigned | OrderPickedUp | OrderDelivered;
export type Notification = EtaUpdated | DriverNearby;

export interface Events {
  'driver-locations': DriverLocation;
  'order-events': OrderEvent;
  notifications: Notification;
}
