import { positiveInteger } from "../config.js";
import { buildServer, type RouteSource } from "../server.js";
import type { RoutePoint } from "../services/history.js";
import { startLiveMap } from "../services/live-map.js";
import { createBus, onShutdown } from "./common.js";

const port = positiveInteger("PORT", 3000);
const historyUrl = process.env.HISTORY_URL || "http://127.0.0.1:3001";

// Routes are kept by the history service, so ask it.
const history: RouteSource = {
  async getRoute(orderId) {
    const response = await fetch(`${historyUrl}/orders/${encodeURIComponent(orderId)}/route`);
    if (response.status === 404) return undefined;
    if (!response.ok) throw new Error(`History service answered ${response.status}`);
    const route = (await response.json()) as { points: RoutePoint[] };
    return route.points;
  },
};

const bus = createBus();
const liveMap = await startLiveMap(bus);
await bus.start();

const app = await buildServer({ liveMap, history });
await app.listen({ port, host: "127.0.0.1" });
console.log(`Live map on http://localhost:${port}`);

onShutdown(async () => {
  await bus.close();
  await app.close();
});
