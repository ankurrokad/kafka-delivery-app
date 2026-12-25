import type { LatLng } from './events/types.js';

const EARTH_RADIUS_METERS = 6_371_000;
const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

/** Straight-line (great-circle) distance. */
export function distanceMeters(a: LatLng, b: LatLng): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(a.lat)) * Math.cos(toRadians(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.sqrt(h));
}

/**
 * How long a simulated delivery should take: 3 minutes for a very short trip, rising with distance
 * to 6 minutes at 40 km and beyond.
 */
export const deliverySeconds = (meters: number) => 180 + 180 * Math.min(meters / 40_000, 1);

export const metersPerSecond = (kmh: number) => (kmh * 1000) / 3600;
