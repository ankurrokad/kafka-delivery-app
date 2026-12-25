import type { Events } from '../events/types.js';

export type Topic = keyof Events;

export interface EventBus {
  publish<T extends Topic>(topic: T, key: string, event: Events[T]): Promise<void>;
  subscribe<T extends Topic>(
    topic: T,
    group: string,
    handler: (event: Events[T], key: string) => Promise<void>,
  ): Promise<void>;
  start(): Promise<void>;
  close(): Promise<void>;
}
