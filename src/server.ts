import { fileURLToPath } from 'node:url';
import fastifyStatic from '@fastify/static';
import fastifyWebsocket from '@fastify/websocket';
import Fastify from 'fastify';
import type { History } from './services/history.js';
import type { LiveMap } from './services/live-map.js';

const directory = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));

export async function buildServer({ liveMap, history }: { liveMap: LiveMap; history: History }) {
  const app = Fastify({ forceCloseConnections: true });

  await app.register(fastifyWebsocket);
  await app.register(fastifyStatic, { root: directory('../public/') });
  await app.register(fastifyStatic, {
    root: directory('../node_modules/leaflet/dist/'),
    prefix: '/leaflet/',
    decorateReply: false,
  });

  await app.register(fastifyStatic, {
    root: directory('../node_modules/maplibre-gl/dist/'),
    prefix: '/maplibre/',
    decorateReply: false,
  });
  await app.register(fastifyStatic, {
    root: directory('../node_modules/@maplibre/maplibre-gl-leaflet/'),
    prefix: '/maplibre-leaflet/',
    decorateReply: false,
  });

  app.get('/ws', { websocket: true }, (socket) => {
    const disconnect = liveMap.connect((event) => socket.send(JSON.stringify(event)));
    socket.on('close', disconnect);
  });

  app.get<{ Params: { orderId: string } }>('/orders/:orderId/route', async (request, reply) => {
    const { orderId } = request.params;
    const points = history.getRoute(orderId);
    if (!points) return reply.code(404).send({ error: 'Unknown order' });
    return { orderId, points };
  });

  return app;
}
