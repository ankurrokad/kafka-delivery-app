/** The in-memory bus delivers on microtasks, so one macrotask turn flushes it. */
export const flush = () => new Promise<void>((resolve) => setImmediate(resolve));
