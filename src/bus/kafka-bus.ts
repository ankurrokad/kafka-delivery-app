import KafkaClient from '@confluentinc/kafka-javascript';
import type { Events } from '../events/types.js';
import type { EventBus, Topic } from './types.js';

const { Kafka, logLevel } = KafkaClient.KafkaJS;

type Handler = (event: never, key: string) => Promise<void>;

export class KafkaBus implements EventBus {
  private readonly kafka;
  private readonly producer;
  private readonly consumers: { disconnect(): Promise<void> }[] = [];
  /** group -> topic -> handler */
  private readonly groups = new Map<string, Map<string, Handler>>();

  constructor(broker = 'localhost:9092') {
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
    handler: (event: Events[T], key: string) => Promise<void>,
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
      await consumer.run({
        eachMessage: async ({ topic, message }) => {
          try {
            const event = JSON.parse(String(message.value)) as never;
            await handlers.get(topic)!(event, String(message.key));
          } catch (error) {
            console.error(`Handler for group "${group}" on topic "${topic}" failed`, error);
          }
        },
      });
      this.consumers.push(consumer);
    }
  }

  async close(): Promise<void> {
    await Promise.all(this.consumers.map((consumer) => consumer.disconnect()));
    await this.producer.disconnect();
  }
}
