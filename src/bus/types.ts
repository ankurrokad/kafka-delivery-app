import type { Events } from '../events/types.js';

export type Topic = keyof Events;

export interface Delivery {
  /** True for an event this group had already handled, delivered again to rebuild state. */
  replay: boolean;
}

export interface EventBus {
  publish<T extends Topic>(topic: T, key: string, event: Events[T]): Promise<void>;
  subscribe<T extends Topic>(
    topic: T,
    group: string,
    handler: (event: Events[T], key: string, delivery?: Delivery) => Promise<void>,
  ): Promise<void>;
  /**
   * For a group that keeps state in memory: `reset` clears it whenever the group's partitions are
   * reassigned, and the bus then replays the new ones to rebuild it.
   */
  onReassign(group: string, reset: () => void): void;
  start(): Promise<void>;
  close(): Promise<void>;
}
