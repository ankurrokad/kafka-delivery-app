import { InMemoryBus } from "./bus/in-memory-bus.js";
import { KafkaBus } from "./bus/kafka-bus.js";
import type { EventBus } from "./bus/types.js";
import { buildServer } from "./server.js";
import { startEta } from "./services/eta.js";
import { startGeofence } from "./services/geofence.js";
import { startHistory } from "./services/history.js";
import { startLiveMap } from "./services/live-map.js";
import { createSimulator } from "./services/simulator.js";

function positiveInteger(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${name} must be a positive integer, got "${raw}"`);
  }
  return value;
}

function createBus(): EventBus {
  const kind = process.env.BUS || "kafka";
  // Replaying on start rebuilds what the services knew before a restart.
  if (kind === "kafka")
    return new KafkaBus(process.env.KAFKA_BROKER || undefined, { replay: true });
  if (kind === "memory") return new InMemoryBus();
  throw new Error(`BUS must be "kafka" or "memory", got "${kind}"`);
}

const port = positiveInteger("PORT", 3000);
const driverCount = positiveInteger("DRIVER_COUNT", 60);
const tickMs = positiveInteger("TICK_MS", 2000);

const bus = createBus();

// Subscribers first, so that nothing the simulator publishes is missed.
const liveMap = await startLiveMap(bus);
const history = await startHistory(bus);
await startEta(bus);
await startGeofence(bus);
const startSimulator = await createSimulator(bus, { driverCount, tickMs });
await bus.start();

const app = await buildServer({ liveMap, history });
await app.listen({ port, host: "127.0.0.1" });
const stopSimulator = startSimulator();
console.log(`Live map on http://localhost:${port}`);

async function shutdown() {
  stopSimulator();
  // Let events already in flight finish before the bus stops accepting publishes.
  await new Promise((resolve) => setImmediate(resolve));
  await bus.close();
  await app.close();
  process.exit(0);
}

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
