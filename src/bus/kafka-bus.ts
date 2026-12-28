import KafkaClient from '@confluentinc/kafka-javascript';
import type { Events } from '../events/types.js';
import type { Delivery, EventBus, Topic } from './types.js';

const { Kafka, logLevel, PartitionAssigners } = KafkaClient.KafkaJS;
const { CODES } = KafkaClient;

type Handler = (event: never, key: string, delivery?: Delivery) => Promise<void>;
type Consumer = ReturnType<InstanceType<typeof Kafka>['consumer']>;
/** Called when the group gives this instance partitions, or takes them away. */
type RebalanceCallback = (
  error: { code: number },
  assignment: { topic: string; partition: number }[],
  fns: { assign(partitions: { topic: string; partition: number; offset: number }[]): void },
) => Promise<void>;

export class KafkaBus implements EventBus {
  private readonly kafka;
  private readonly producer;
  private readonly consumers: Consumer[] = [];
  private readonly replay: boolean;
  /** group -> clears the state built from its partitions */
  private readonly resets = new Map<string, () => void>();
  /** group -> topic -> handler */
  private readonly groups = new Map<string, Map<string, Handler>>();

  /**
   * With `replay`, every start reads the partitions this instance is given from the beginning, and
   * start() resolves once it has caught up on them. A group with an onReassign() handler also
   * replays after every later reassignment; other groups carry on from their saved offsets.
   */
  constructor(broker = 'localhost:9092', { replay = false } = {}) {
    this.replay = replay;
    this.kafka = new Kafka({
      kafkaJS: { brokers: [broker], logLevel: logLevel.WARN },
      'broker.address.family': 'v4',
    });
    this.producer = this.kafka.producer();
  }

  async publish<T extends Topic>(topic: T, key: string, event: Events[T]): Promise<void> {
    await this.producer.send({ topic, messages: [{ key, value: JSON.stringify(event) }] });
  }

  onReassign(group: string, reset: () => void): void {
    this.resets.set(group, reset);
  }

  /** Only records the handler. Consumers are created by start(). */
  async subscribe<T extends Topic>(
    topic: T,
    group: string,
    handler: (event: Events[T], key: string, delivery?: Delivery) => Promise<void>,
  ): Promise<void> {
    const handlers = this.groups.get(group) ?? new Map<string, Handler>();
    if (handlers.has(topic)) {
      throw new Error(`Group "${group}" already has a handler for topic "${topic}"`);
    }
    handlers.set(topic, handler);
    this.groups.set(group, handlers);
  }

  async start(): Promise<void> {
    await this.producer.connect();
    for (const [group, handlers] of this.groups) {
      /** The group's saved offset for each partition, as first seen: replaying can move it back. */
      const saved = new Map<string, number>();
      /** Partitions still being replayed, each with the offset to reach. */
      const behind = new Map<string, number>();
      let started = !this.replay;
      let caughtUp = () => {};
      let failed = (_error: unknown) => {};
      const replayed = new Promise<void>((resolve, reject) => {
        caughtUp = () => {
          started = true;
          resolve();
        };
        failed = reject;
      });
      if (started) caughtUp();

      // Until it has caught up once, and after that for a group that can reset its state, every
      // assignment starts over from the beginning.
      const reset = this.resets.get(group);
      const replayAssigned: RebalanceCallback = async (error, assignment, { assign }) => {
        if ((started && !reset) || error.code !== CODES.ERRORS.ERR__ASSIGN_PARTITIONS) return;
        try {
          const partitions = await this.offsets(consumer, assignment);
          behind.clear();
          reset?.();
          if (reset) {
            const names = assignment.map((p) => `${p.topic}:${p.partition}`).sort();
            console.log(`Group "${group}" rebuilding from ${names.join(', ') || 'no partitions'}`);
          }
          for (const p of partitions) {
            const position = `${p.topic}:${p.partition}`;
            saved.set(position, Math.max(p.saved, saved.get(position) ?? -1));
            if (p.end > p.start) behind.set(position, p.end);
          }
          assign(partitions.map(({ topic, partition, start }) => ({ topic, partition, offset: start })));
          if (behind.size === 0) caughtUp();
        } catch (cause) {
          console.error(`Group "${group}" could not replay its partitions`, cause);
          failed(cause);
        }
      };

      // fromBeginning applies only to a group with no saved offsets.
      // A killed process stays in its group until the session times out, and
      // until then its replacement gets no partitions. 6 s is the broker's minimum.
      const consumer: Consumer = this.kafka.consumer({
        kafkaJS: {
          groupId: group,
          fromBeginning: true,
          sessionTimeout: 6000,
          heartbeatInterval: 2000,
          // Gives one instance the same partition numbers of every topic, so a driver's orders and
          // locations arrive together. Needs both topics to have the same partition count.
          partitionAssigners: [PartitionAssigners.range],
        },
        ...(this.replay && { rebalance_cb: replayAssigned }),
      });
      await consumer.connect();
      await consumer.subscribe({ topics: [...handlers.keys()] });

      await consumer.run({
        eachMessage: async ({ topic, partition, message }) => {
          const position = `${topic}:${partition}`;
          const offset = Number(message.offset);
          try {
            const event = JSON.parse(String(message.value)) as never;
            await handlers.get(topic)!(event, String(message.key), {
              replay: offset < (saved.get(position) ?? 0),
            });
          } catch (error) {
            console.error(`Handler for group "${group}" on topic "${topic}" failed`, error);
          }
          const end = behind.get(position);
          if (end !== undefined && offset >= end - 1) {
            behind.delete(position);
            if (behind.size === 0) caughtUp();
          }
        },
      });
      this.consumers.push(consumer);
      await replayed;
    }
  }

  /** For each partition: its first and next offset, and the group's saved offset, if it has one. */
  private async offsets(consumer: Consumer, assigned: { topic: string; partition: number }[]) {
    const admin = this.kafka.admin();
    await admin.connect();
    try {
      const all = [];
      for (const topic of new Set(assigned.map((p) => p.topic))) {
        for (const { partition, low, high } of await admin.fetchTopicOffsets(topic)) {
          if (!assigned.some((p) => p.topic === topic && p.partition === partition)) continue;
          all.push({ topic, partition, start: Number(low), end: Number(high) });
        }
      }
      if (all.length === 0) return [];
      // Ask through the consumer: in client 1.11.1, admin.fetchOffsets() crashes the process on a
      // broker where no group has saved an offset yet.
      const committed = await consumer.committed(all, 10_000);
      return all.map((p) => {
        const entry = committed.find((c) => c.topic === p.topic && c.partition === p.partition);
        return { ...p, saved: Number(entry?.offset ?? -1) };
      });
    } finally {
      await admin.disconnect();
    }
  }

  async close(): Promise<void> {
    await Promise.all(this.consumers.map((consumer) => consumer.disconnect()));
    await this.producer.disconnect();
  }
}
