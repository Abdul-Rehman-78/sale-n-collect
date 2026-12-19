import "server-only";

/**
 * Opt-in query timing for diagnosing slow navigations. Enable with DB_TRACE=1
 * in .env.local (or the shell) and read the server console; off by default.
 */
const ENABLED = process.env.DB_TRACE === "1";

export async function traced<T>(label: string, run: () => PromiseLike<T>): Promise<T> {
  if (!ENABLED) return run();
  const started = performance.now();
  try {
    return await run();
  } finally {
    console.info(`[db] ${label} ${(performance.now() - started).toFixed(0)}ms`);
  }
}
