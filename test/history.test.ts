import { describe, expect, it } from 'vitest';
import { startHistory, type History } from '../src/services/history.js';
import { near, restaurant, setup } from './fixtures.js';

const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

describe('history', () => {
  it('returns only the points of the order, in order', async () => {
    let history!: History;
    const t = await setup(async (bus) => (history = await startHistory(bus)));
    await t.moveTo(near); // before the order
    await tick();
    await t.assign();
    await t.moveTo(restaurant);
    await t.moveTo(near);
    await t.deliver();
    await tick();
    await t.moveTo(restaurant); // after the order

    expect(history.getRoute('o1')).toMatchObject([restaurant, near]);
    expect(history.getRoute('unknown')).toBeUndefined();
  });
});
