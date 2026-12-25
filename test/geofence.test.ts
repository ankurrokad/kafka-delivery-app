import { describe, expect, it } from 'vitest';
import { startGeofence } from '../src/services/geofence.js';
import { customer, near, restaurant, setup } from './fixtures.js';

describe('geofence', () => {
  it('notifies once per order, after pickup, within 500 m', async () => {
    const t = await setup(startGeofence);
    await t.assign();
    await t.moveTo(near); // close, but not picked up yet
    await t.moveTo(restaurant);
    await t.pickUp();
    expect(t.notifications).toEqual([]);

    await t.moveTo(near);
    await t.moveTo(customer);
    expect(t.notifications).toMatchObject([{ type: 'DriverNearby', orderId: 'o1', driverId: 'd1' }]);
  });

  it('notifies when the driver is already close at pickup', async () => {
    const t = await setup(startGeofence);
    await t.assign();
    await t.moveTo(near);
    await t.pickUp();
    expect(t.notifications).toHaveLength(1);
  });

  it('tolerates a location arriving before the order', async () => {
    const t = await setup(startGeofence);
    await t.moveTo(restaurant);
    await t.assign();
    await t.pickUp();
    await t.moveTo(near);
    expect(t.notifications).toHaveLength(1);
  });

  it('is silent after delivery', async () => {
    const t = await setup(startGeofence);
    await t.assign();
    await t.pickUp();
    await t.deliver();
    await t.moveTo(near);
    expect(t.notifications).toEqual([]);
  });
});
