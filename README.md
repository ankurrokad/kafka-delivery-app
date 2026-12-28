# Kafka delivery app

[![CI](https://github.com/ankurrokad/kafka-delivery-app/actions/workflows/ci.yml/badge.svg)](https://github.com/ankurrokad/kafka-delivery-app/actions/workflows/ci.yml)

A live delivery tracking demo, built to learn Kafka. Simulated drivers pick up orders across
the Greater Toronto Area and deliver them, while a map shows their positions, ETAs and "nearby" messages.

The services talk through Kafka. They can run together in one Node.js process or each in its own, and
ETA and geofence can run as more than one copy.

![Map with drivers, restaurants, customers and a list of active deliveries](docs/screenshot.jpg)

## Quick start

Requires [Node.js](https://nodejs.org) 24 and [Docker](https://www.docker.com) with Compose.

```sh
git clone https://github.com/ankurrokad/kafka-delivery-app.git
cd kafka-delivery-app
npm install
docker compose up -d    # Kafka, and a web UI on http://localhost:8080
npm run topics          # once, to create the topics
npm run dev
```

Open <http://localhost:3000>. The server listens on `127.0.0.1` only, and the browser needs
internet access to load the basemap. Press `Ctrl+C` to stop. `npm run dev` uses nodemon to restart the server when a file in `src/`
changes; orders and routes are rebuilt from Kafka (with `BUS=memory` they are lost), and open pages
reconnect on their own.

### Configuration

| Variable | Default | Meaning |
|---|---|---|
| `BUS` | `kafka` | `kafka`, or `memory` to run without Docker |
| `KAFKA_BROKER` | `localhost:9092` | Kafka address |
| `PORT` | `3000` | HTTP port |
| `DRIVER_COUNT` | `60` | Number of simulated drivers |
| `TICK_MS` | `2000` | How often drivers move and report, in milliseconds |

```sh
DRIVER_COUNT=10 npm run dev                 # macOS, Linux
$env:DRIVER_COUNT = '10'; npm run dev       # Windows PowerShell
```

Drivers travel in straight lines. The customer is 0.6 to 40 km from the restaurant, and each order gets
its own speed so that a delivery takes about 3 to 6 minutes, longer for longer trips. Long trips are
therefore much faster than real traffic.

## Running each service on its own

`npm run dev` runs everything in one process. To run the services as separate processes instead, stop
it and use one terminal for each:

```sh
npm run dev:simulator
npm run dev:eta
npm run dev:geofence
npm run dev:history    # route API on http://localhost:3001
npm run dev:web        # the map on http://localhost:3000, which asks history for routes
```

They need Kafka (`BUS=memory` works only with `npm run dev`). Each re-reads its topics on start, so it
can take a minute or more to report that it is running.

### Running more than one copy

ETA and geofence can run as several copies: start `npm run dev:eta` or `npm run dev:geofence` again in
another terminal. The copies of a service share the topics' 3 partitions, so at most 3 of them have
work. Whenever a copy joins or leaves, each one clears its state, replays the partitions it now has and
logs them:

```
Group "eta" rebuilding from driver-locations:0, driver-locations:1, order-events:0, order-events:1
```

Run one copy of the others:

- **Simulator.** Every copy would move the same drivers.
- **History and web.** Each copy would have only its share of the events. A second one on the same
  machine also needs its own port (`HISTORY_PORT` or `PORT`).

## Copying events to Postgres

`docker compose up -d` also starts Postgres and [Kafka Connect](https://kafka.apache.org/documentation/#connect).
After `npm run topics`, register the connector once. In PowerShell:

```powershell
Invoke-RestMethod -Method Put -Uri http://localhost:8083/connectors/postgres-sink/config -ContentType application/json -InFile connect/postgres-sink.json
```

Connect then copies `order-events` and `driver-locations` into the `events` table. `notifications` is
not copied. To check the connector and count the saved events:

```sh
curl http://localhost:8083/connectors/postgres-sink/status
docker compose exec postgres psql -U delivery -c "SELECT topic, count(*) FROM events GROUP BY topic"
```

The `orders` and `driver_locations` views in [`db/init.sql`](db/init.sql) are there for queries.

## Architecture

```mermaid
flowchart LR
  sim[Simulator] -->|driver-locations<br/>order-events| bus((Event bus))
  bus --> eta[ETA]
  bus --> geo[Geofence]
  bus --> hist[History]
  bus --> live[Live map]
  eta -->|notifications| bus
  geo -->|notifications| bus
  live -->|WebSocket| browser[Browser]
  hist -->|HTTP| browser
```

`src/main.ts` creates the bus and passes it to each service; the files in `src/apps/` do the same for
one service each. Services never import each other.

| Service | Reads | Does |
|---|---|---|
| Simulator | nothing | Creates orders, moves drivers, publishes order events and locations |
| Live map | all three topics | Forwards events to browsers |
| ETA | locations, order events | Publishes `EtaUpdated`: straight-line distance (via the restaurant before pickup) at the order's speed |
| Geofence | locations, order events | Publishes `DriverNearby` once per order, after pickup, within 500 m of the customer |
| History | locations, order events | Keeps each order's route |

### Topics

| Topic | Key | Events |
|---|---|---|
| `driver-locations` | `driverId` | `DriverLocation` |
| `order-events` | `driverId` | `OrderAssigned`, `OrderPickedUp`, `OrderDelivered` |
| `notifications` | `orderId` | `EtaUpdated`, `DriverNearby` |

Every event has `eventId`, `type` and `occurredAt` (ISO 8601). The full shapes are in
[`src/events/types.ts`](src/events/types.ts).

### Bus rules

The [Kafka bus](src/bus/kafka-bus.ts) runs one consumer group per service. Events stay in Kafka, and
on start each copy replays the partitions it is given from the beginning to rebuild its state. ETA and
geofence do this again after every reassignment. Events before the group's saved offset are marked as
replayed, so that they are not published again. The range assignor gives a copy the same partition
numbers of `driver-locations` and `order-events`; both are keyed by `driverId` and have 3 partitions,
so a driver's locations and orders reach the same copy. Ordering holds within a partition only, and an
event can be delivered more than once.

The [in-memory bus](src/bus/in-memory-bus.ts) follows these rules:

- Every group subscribed to a topic receives each event.
- A group can have one handler per topic.
- For each topic, a group handles one event at a time, in publish order.
- `publish` does not wait for handlers.
- A failing handler is logged and the group moves on. Other groups are unaffected.
- Events are copied through JSON, so services never share objects.
- Nothing is persisted or replayed.
- `close` refuses new publishes and waits for queued events.

## HTTP API

| Route | Returns |
|---|---|
| `GET /` | The map page |
| `GET /ws` | WebSocket stream of events as JSON. On connect, the state of active orders is sent first. |
| `GET /orders/:orderId/route` | `{ "orderId": "...", "points": [{ "lat", "lng", "occurredAt" }] }`, or `404` for an unknown order |

Order ids are shown on the order cards.

## Development

```sh
npm test            # bus rules, geofence, ETA and history
npm run typecheck
```

```
src/
  apps/       entry files for running one service each
  bus/        EventBus interface, Kafka and in-memory implementations
  events/     event types and factory
  services/   simulator, live-map, eta, geofence, history
  area.ts     outline of the delivery area
  geo.ts      distance and speed
  server.ts   HTTP and WebSocket
  main.ts     runs every service in one process
public/       map page (plain HTML, CSS and JavaScript)
test/
```

Deliveries cover the Greater Toronto Area, on land only. To change the area, edit the outline in
[`src/area.ts`](src/area.ts) and the starting view in [`public/map.js`](public/map.js).

## Known gaps

- **Redelivery.** Geofence can notify twice, and History can store duplicate points.
- **Replays.** State is rebuilt by replaying from the beginning, so startup, and for ETA and geofence
  every reassignment, gets slower as the topics grow.
- **Ordering.** Nothing orders one topic against another, so a location can arrive before the order
  it belongs to.
- **Scaling.** Only ETA and geofence can run as more than one copy.

## Credits

Map display by [Leaflet](https://leafletjs.com) and [MapLibre GL](https://maplibre.org), tiles by
[OpenFreeMap](https://openfreemap.org) and [OpenMapTiles](https://openmaptiles.org), map data from
[OpenStreetMap](https://www.openstreetmap.org/copyright) contributors.
