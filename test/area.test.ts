import { describe, expect, it } from 'vitest';
import { inArea, randomPointAnywhere } from '../src/area.js';

describe('delivery area', () => {
  it.each([
    ['downtown Toronto', 43.66, -79.385],
    ['Mississauga', 43.59, -79.645],
    ['Brampton', 43.685, -79.76],
    ['Markham', 43.857, -79.337],
    ['Oshawa', 43.898, -78.865],
  ])('includes %s', (_, lat, lng) => {
    expect(inArea({ lat, lng })).toBe(true);
  });

  it.each([
    ['Lake Ontario off Toronto', 43.58, -79.38],
    ['Lake Ontario off Oakville', 43.4, -79.6],
    ['Lake Ontario off Scarborough', 43.68, -79.2],
    ['Lake Simcoe', 44.3, -79.4],
    ['Lake Scugog', 44.17, -78.85],
  ])('excludes %s', (_, lat, lng) => {
    expect(inArea({ lat, lng })).toBe(false);
  });

  it('only picks points inside the area', () => {
    for (let i = 0; i < 500; i++) expect(inArea(randomPointAnywhere())).toBe(true);
  });
});
