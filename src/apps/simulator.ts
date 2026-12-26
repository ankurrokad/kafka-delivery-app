import { positiveInteger } from "../config.js";
import { createSimulator } from "../services/simulator.js";
import { createBus, onShutdown } from "./common.js";

const driverCount = positiveInteger("DRIVER_COUNT", 60);
const tickMs = positiveInteger("TICK_MS", 2000);

const bus = createBus();
const startSimulator = await createSimulator(bus, { driverCount, tickMs });
await bus.start();
const stopSimulator = startSimulator();
console.log(`Simulator running with ${driverCount} drivers`);

onShutdown(async () => {
  stopSimulator();
  // Let events already in flight finish before the bus stops accepting publishes.
  await new Promise((resolve) => setImmediate(resolve));
  await bus.close();
});
