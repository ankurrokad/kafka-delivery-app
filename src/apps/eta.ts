import { startEta } from "../services/eta.js";
import { createBus, onShutdown } from "./common.js";

const bus = createBus();
await startEta(bus);
await bus.start();
console.log("ETA service running");

onShutdown(() => bus.close());
