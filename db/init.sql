-- Runs once, when the Postgres volume is first created.

CREATE TABLE events (
  event_id uuid GENERATED ALWAYS AS ((event ->> 'eventId')::uuid) STORED PRIMARY KEY,
  topic    text NOT NULL,
  event    jsonb NOT NULL
);

-- Kafka can deliver an event again. Keep the first copy and skip the rest.
CREATE FUNCTION skip_saved_event() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM events WHERE event_id = (NEW.event ->> 'eventId')::uuid) THEN
    RETURN NULL;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER skip_saved_event BEFORE INSERT ON events
  FOR EACH ROW EXECUTE FUNCTION skip_saved_event();

CREATE VIEW orders AS
SELECT
  event ->> 'orderId' AS order_id,
  max(event ->> 'driverId') AS driver_id,
  max((event ->> 'occurredAt')::timestamptz) FILTER (WHERE event ->> 'type' = 'OrderAssigned') AS assigned_at,
  max((event ->> 'occurredAt')::timestamptz) FILTER (WHERE event ->> 'type' = 'OrderPickedUp') AS picked_up_at,
  max((event ->> 'occurredAt')::timestamptz) FILTER (WHERE event ->> 'type' = 'OrderDelivered') AS delivered_at
FROM events
WHERE topic = 'order-events'
GROUP BY event ->> 'orderId';

CREATE VIEW driver_locations AS
SELECT
  event ->> 'driverId' AS driver_id,
  (event ->> 'lat')::double precision AS lat,
  (event ->> 'lng')::double precision AS lng,
  (event ->> 'occurredAt')::timestamptz AS occurred_at
FROM events
WHERE topic = 'driver-locations';
