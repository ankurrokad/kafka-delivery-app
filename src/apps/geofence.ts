import { startGeofence } from "../services/geofence.js";
import { createBus, onShutdown } from "./common.js";

const bus = createBus();
await startGeofence(bus);
await bus.start();
console.log("Geofence service running");

onShutdown(() => bus.close());
