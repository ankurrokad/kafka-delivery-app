import KafkaClient from '@confluentinc/kafka-javascript';
import type { Events } from '../events/types.js';
import type { Delivery, EventBus, Topic } from './types.js';

const { Kafka, logLevel } = KafkaClient.KafkaJS;

type Handler = (event: never, key: string, delivery?: Delivery) => Promise<void>;
type Consumer = ReturnType<InstanceType<typeof Kafka>['consumer']>;

export class KafkaBus implements EventBus {
  private readonly kafka;
  private readonly producer;
  private readonly consumers: Consumer[] = [];
  private readonly replay: boolean;
  /** group -> topic -> handler */
  private readonly groups = new Map<string, Map<string, Handler>>();

  /**
   * With `replay`, every start reads each topic from the beginning, and start() resolves once it has
   * caught up. This needs one instance per group, which then owns every partition.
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
      // fromBeginning applies only to a group with no saved offsets.
      // A killed process stays in its group until the session times out, and
      // until then its replacement gets no partitions. 6 s is the broker's minimum.
      const consumer = this.kafka.consumer({
        kafkaJS: {
          groupId: group,
          fromBeginning: true,
          sessionTimeout: 6000,
          heartbeatInterval: 2000,
        },
      });
      await consumer.connect();
      await consumer.subscribe({ topics: [...handlers.keys()] });
      // Read the saved offsets before seeking, because replaying moves them.
      const partitions = this.replay ? await this.partitions(consumer, [...handlers.keys()]) : [];

      const behind = new Map(
        partitions.filter((p) => p.end > p.start).map((p) => [`${p.topic}:${p.partition}`, p]),
      );
      let caughtUp = () => {};
      const replayed = new Promise<void>((resolve) => (caughtUp = resolve));
      if (behind.size === 0) caughtUp();

      for (const { topic, partition, start } of partitions) {
        consumer.seek({ topic, partition, offset: String(start) });
      }
      await consumer.run({
        eachMessage: async ({ topic, partition, message }) => {
          const position = `${topic}:${partition}`;
          const offset = Number(message.offset);
          const saved = partitions.find((p) => p.topic === topic && p.partition === partition)?.saved;
          try {
            const event = JSON.parse(String(message.value)) as never;
            await handlers.get(topic)!(event, String(message.key), {
              replay: offset < (saved ?? 0),
            });
          } catch (error) {
            console.error(`Handler for group "${group}" on topic "${topic}" failed`, error);
          }
          const target = behind.get(position);
          if (target && offset >= target.end - 1) {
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
  private async partitions(consumer: Consumer, topics: string[]) {
    const admin = this.kafka.admin();
    await admin.connect();
    try {
      const all = [];
      for (const topic of topics) {
        for (const { partition, low, high } of await admin.fetchTopicOffsets(topic)) {
          all.push({ topic, partition, start: Number(low), end: Number(high) });
        }
      }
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
