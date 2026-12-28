import type { Events } from '../events/types.js';
import type { EventBus, Topic } from './types.js';

interface Subscription {
  handler: (event: never, key: string) => Promise<void>;
  /** Resolves when everything queued so far has been handled. */
  tail: Promise<void>;
}

type ErrorLogger = (message: string, error: unknown) => void;

export class InMemoryBus implements EventBus {
  private readonly topics = new Map<Topic, Map<string, Subscription>>();
  private closed = false;

  constructor(private readonly logError: ErrorLogger = console.error) {}

  async publish<T extends Topic>(topic: T, key: string, event: Events[T]): Promise<void> {
    if (this.closed) throw new Error(`Cannot publish to "${topic}": bus is closed`);

    const json = JSON.stringify(event);
    for (const [group, subscription] of this.topics.get(topic) ?? []) {
      subscription.tail = subscription.tail.then(async () => {
        try {
          await subscription.handler(JSON.parse(json) as never, key);
        } catch (error) {
          this.logError(`Handler for group "${group}" on topic "${topic}" failed`, error);
        }
      });
    }
  }

  async subscribe<T extends Topic>(
    topic: T,
    group: string,
    handler: (event: Events[T], key: string) => Promise<void>,
  ): Promise<void> {
    if (this.closed) throw new Error(`Cannot subscribe to "${topic}": bus is closed`);

    const groups = this.topics.get(topic) ?? new Map<string, Subscription>();
    if (groups.has(group)) {
      throw new Error(`Group "${group}" already has a handler for topic "${topic}"`);
    }
    groups.set(group, { handler, tail: Promise.resolve() });
    this.topics.set(topic, groups);
  }

  /** One process owns everything, so nothing is ever reassigned. */
  onReassign(): void {}

  async start(): Promise<void> {}

  async close(): Promise<void> {
    this.closed = true;
    const subscriptions = [...this.topics.values()].flatMap((groups) => [...groups.values()]);
    await Promise.all(subscriptions.map((subscription) => subscription.tail));
  }
}
