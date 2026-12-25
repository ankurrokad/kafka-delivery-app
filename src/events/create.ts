import { randomUUID } from 'node:crypto';

export function createEvent<Type extends string, Fields extends object>(type: Type, fields: Fields) {
  return { ...fields, eventId: randomUUID(), type, occurredAt: new Date().toISOString() };
}
