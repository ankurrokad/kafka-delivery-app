import Fastify from "fastify";
import { positiveInteger } from "../config.js";
import { addRouteApi } from "../server.js";
import { startHistory } from "../services/history.js";
import { createBus, onShutdown } from "./common.js";

const port = positiveInteger("HISTORY_PORT", 3001);

const bus = createBus();
const history = await startHistory(bus);
await bus.start();

const app = Fastify({ forceCloseConnections: true });
addRouteApi(app, history);
await app.listen({ port, host: "127.0.0.1" });
console.log(`History service on http://localhost:${port}`);

onShutdown(async () => {
  await bus.close();
  await app.close();
});
