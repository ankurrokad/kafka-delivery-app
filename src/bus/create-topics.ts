import KafkaClient from "@confluentinc/kafka-javascript";
import type { Topic } from "./types.js";

const { Kafka } = KafkaClient.KafkaJS;

const topics: Topic[] = ["driver-locations", "order-events", "notifications"];

const admin = new Kafka({
  kafkaJS: { brokers: [process.env.KAFKA_BROKER || "localhost:9092"] },
  "broker.address.family": "v4",
}).admin();

await admin.connect();
await admin.createTopics({
  topics: topics.map((topic) => ({
    topic,
    numPartitions: 3,
    replicationFactor: 1,
  })),
});
console.log("Topics:", await admin.listTopics());
await admin.disconnect();
