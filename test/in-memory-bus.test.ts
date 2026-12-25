import { describe, expect, it, vi } from 'vitest';
import { InMemoryBus } from '../src/bus/in-memory-bus.js';
import { createEvent } from '../src/events/create.js';
import type { DriverLocation } from '../src/events/types.js';
import { flush } from './helpers.js';

const location = (driverId: string): DriverLocation =>
  createEvent('DriverLocation', { driverId, lat: 1, lng: 2 });

const publish = (bus: InMemoryBus, id: string) => bus.publish('driver-locations', id, location(id));

describe('InMemoryBus', () => {
  it('gives every group each event, with its key', async () => {
    const bus = new InMemoryBus();
    const a = vi.fn(async () => {});
    const b = vi.fn(async () => {});
    await bus.subscribe('driver-locations', 'a', a);
    await bus.subscribe('driver-locations', 'b', b);
    await publish(bus, 'd1');
    await flush();
    for (const handler of [a, b]) {
      expect(handler).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ driverId: 'd1' }), 'd1');
    }
  });

  it('allows one handler per group per topic', async () => {
    const bus = new InMemoryBus();
    await bus.subscribe('driver-locations', 'a', async () => {});
    await expect(bus.subscribe('driver-locations', 'a', async () => {})).rejects.toThrow('already');
    await expect(bus.subscribe('order-events', 'a', async () => {})).resolves.toBeUndefined();
  });

  it('processes one event at a time, in publish order', async () => {
    const bus = new InMemoryBus();
    const log: string[] = [];
    await bus.subscribe('driver-locations', 'a', async ({ driverId }) => {
      log.push(`start ${driverId}`);
      await new Promise((resolve) => setTimeout(resolve, driverId === 'd1' ? 20 : 0));
      log.push(`end ${driverId}`);
    });
    await publish(bus, 'd1');
    await publish(bus, 'd2');
    await bus.close();
    expect(log).toEqual(['start d1', 'end d1', 'start d2', 'end d2']);
  });

  it('does not wait for handlers in publish', async () => {
    const bus = new InMemoryBus();
    let release = () => {};
    const blocked = new Promise<void>((resolve) => (release = resolve));
    let finished = false;
    await bus.subscribe('driver-locations', 'a', async () => {
      await blocked;
      finished = true;
    });
    await publish(bus, 'd1');
    expect(finished).toBe(false);
    release();
    await bus.close();
    expect(finished).toBe(true);
  });

  it('logs a failing handler and carries on, without affecting other groups', async () => {
    const logError = vi.fn();
    const bus = new InMemoryBus(logError);
    const failing: string[] = [];
    const healthy: string[] = [];
    await bus.subscribe('driver-locations', 'failing', async ({ driverId }) => {
      if (driverId === 'd1') throw new Error('boom');
      failing.push(driverId);
    });
    await bus.subscribe('driver-locations', 'healthy', async ({ driverId }) => {
      healthy.push(driverId);
    });
    await publish(bus, 'd1');
    await publish(bus, 'd2');
    await bus.close();
    expect(failing).toEqual(['d2']);
    expect(healthy).toEqual(['d1', 'd2']);
    expect(logError).toHaveBeenCalledTimes(1);
  });

  it('gives each group its own copy of the event', async () => {
    const bus = new InMemoryBus();
    const original = location('d1');
    const received: DriverLocation[] = [];
    for (const group of ['a', 'b']) {
      await bus.subscribe('driver-locations', group, async (event) => {
        received.push(event);
      });
    }
    await bus.publish('driver-locations', 'd1', original);
    original.lat = 99;
    await bus.close();
    expect(received).toHaveLength(2);
    expect(received[0]).not.toBe(received[1]);
    expect(received.map((event) => event.lat)).toEqual([1, 1]);
  });

  it('refuses publishes after close', async () => {
    const bus = new InMemoryBus();
    await bus.close();
    await expect(publish(bus, 'd1')).rejects.toThrow('closed');
  });
});
