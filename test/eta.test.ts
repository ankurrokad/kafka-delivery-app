import { describe, expect, it } from 'vitest';
import { deliverySeconds, distanceMeters, metersPerSecond } from '../src/geo.js';
import { startEta } from '../src/services/eta.js';
import { customer, near, restaurant, setup } from './fixtures.js';

const seconds = (meters: number) => Math.round(meters / metersPerSecond(25));

describe('eta', () => {
  it('goes via the restaurant before pickup and direct after', async () => {
    const t = await setup(startEta);
    await t.assign();
    await t.moveTo(near);
    await t.pickUp();
    await t.moveTo(near);
    expect(t.notifications).toMatchObject([
      { etaSeconds: seconds(distanceMeters(near, restaurant) + distanceMeters(restaurant, customer)) },
      { etaSeconds: seconds(distanceMeters(near, customer)) },
    ]);
  });

  it('uses the speed of the order', async () => {
    const t = await setup(startEta);
    await t.assign();
    await t.pickUp();
    await t.moveTo(restaurant); // about 2,002 m from the customer
    expect(t.notifications).toMatchObject([{ etaSeconds: 288 }]);
  });

  it('plans deliveries of 3 to 6 minutes, longer for longer trips', () => {
    expect([0, 20_000, 40_000, 60_000].map(deliverySeconds)).toEqual([180, 270, 360, 360]);
  });

  it('publishes nothing without an active order', async () => {
    const t = await setup(startEta);
    await t.moveTo(restaurant);
    await t.assign();
    await t.deliver();
    await t.moveTo(restaurant);
    expect(t.notifications).toEqual([]);
  });
});
