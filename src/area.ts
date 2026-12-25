import type { LatLng } from './events/types.js';

/**
 * Rough outline of the Greater Toronto Area, on land only. The southern edge
 * follows the Lake Ontario shore a little inland, and the northern edge stays
 * below Lake Simcoe and Lake Scugog. Points are [lat, lng], in order.
 */
export const GTA_OUTLINE: [number, number][] = [
  // Lake Ontario shore, west to east
  [43.345, -79.825], // Burlington
  [43.385, -79.750],
  [43.455, -79.690], // Oakville
  [43.510, -79.630],
  [43.562, -79.600], // Port Credit
  [43.600, -79.550],
  [43.640, -79.485], // Humber Bay
  [43.650, -79.380], // downtown
  [43.677, -79.300], // the Beaches
  [43.722, -79.240], // Scarborough Bluffs
  [43.765, -79.190],
  [43.810, -79.125], // Rouge River
  [43.840, -79.090], // Pickering
  [43.842, -79.020], // Ajax
  [43.872, -78.940], // Whitby
  [43.887, -78.830], // Oshawa
  [43.908, -78.690], // Bowmanville
  // Northern and western edges, inland
  [44.030, -78.690],
  [44.030, -79.100],
  [44.120, -79.150],
  [44.130, -79.350],
  [44.120, -79.550],
  [44.050, -79.750],
  [43.900, -79.950], // Caledon
  [43.750, -80.050],
  [43.620, -80.100], // Halton Hills
  [43.470, -80.000],
];

const lats = GTA_OUTLINE.map(([lat]) => lat);
const lngs = GTA_OUTLINE.map(([, lng]) => lng);
const south = Math.min(...lats);
const north = Math.max(...lats);
const west = Math.min(...lngs);
const east = Math.max(...lngs);

/** Ray casting: a point is inside if a ray from it crosses the outline an odd number of times. */
export function inArea({ lat, lng }: LatLng): boolean {
  let inside = false;
  for (let i = 0, j = GTA_OUTLINE.length - 1; i < GTA_OUTLINE.length; j = i++) {
    const [latA, lngA] = GTA_OUTLINE[i]!;
    const [latB, lngB] = GTA_OUTLINE[j]!;
    if (latA > lat !== latB > lat && lng < lngA + ((lat - latA) / (latB - latA)) * (lngB - lngA)) {
      inside = !inside;
    }
  }
  return inside;
}

/** A random point anywhere in the area. */
export function randomPointAnywhere(): LatLng {
  for (;;) {
    const point = {
      lat: south + Math.random() * (north - south),
      lng: west + Math.random() * (east - west),
    };
    if (inArea(point)) return point;
  }
}
