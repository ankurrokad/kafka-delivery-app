import { KafkaBus } from "../bus/kafka-bus.js";

/** Separate processes can only share events through Kafka, so there is no in-memory choice here. */
export function createBus(): KafkaBus {
  // Replaying on start rebuilds what the service knew before a restart.
  return new KafkaBus(process.env.KAFKA_BROKER || undefined, { replay: true });
}

/** Runs `stop` once on Ctrl+C or a kill, then exits. */
export function onShutdown(stop: () => Promise<void>) {
  const shutdown = async () => {
    await stop();
    process.exit(0);
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}
