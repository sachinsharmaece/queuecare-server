// A dependency that hangs must not hang the health check: ioredis queues commands while
// reconnecting, and the orchestrator needs an answer, not a timeout.
export async function isReachable(
  ping: () => Promise<unknown>,
  timeoutMs = 1000,
): Promise<boolean> {
  const attempt = (async () => {
    try {
      await ping();
      return true;
    } catch {
      return false;
    }
  })();
  const timeout = new Promise<false>((resolve) => {
    setTimeout(resolve, timeoutMs, false).unref();
  });
  return Promise.race([attempt, timeout]);
}
