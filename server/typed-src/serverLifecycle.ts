/** Own the listening and graceful-drain lifecycle, independently of game domains. */
export interface ServerLifecycleDependencies {
  port: string | number;
  listen: (port: string | number, callback: () => void) => void;
  beginDrain: (options: { releaseId: string; deadline: number; message: string; persist: false }) => void;
  activeRoundCount: () => number;
  waitingRoomCount: () => number;
  shutdownMessage: (signal: string) => string;
  shutdownReleaseId: string;
  dispose: () => void;
  flushTelemetry: () => Promise<void>;
  flushAnalytics: () => Promise<void>;
  closeNetwork: (done: () => void) => void;
}

export function startServerLifecycle(deps: ServerLifecycleDependencies): void {
  deps.listen(deps.port, () => {
    console.log('Server is running!');
    console.log('Visit http://localhost:' + deps.port);
  });
  let shutdownStarted = false;
  const flushLimitMs = 8_000;

  function closeNetworkAndExit(): void {
    deps.closeNetwork(() => process.exit(0));
    setTimeout(() => process.exit(0), 2_000).unref?.();
  }
  async function closeServerResources(): Promise<void> {
    setTimeout(() => process.exit(0), flushLimitMs).unref?.();
    deps.dispose();
    await deps.flushTelemetry();
    await deps.flushAnalytics();
    closeNetworkAndExit();
  }
  function waitForDrain(deadline: number): void {
    const check = setInterval(() => {
      const drained = deps.activeRoundCount() === 0 && deps.waitingRoomCount() === 0;
      if (!drained && Date.now() < deadline) return;
      clearInterval(check);
      void closeServerResources();
    }, 250);
    check.unref?.();
  }
  function gracefulShutdown(signal: string): void {
    if (shutdownStarted) return;
    shutdownStarted = true;
    const drainMs = Math.max(1_000, Math.min(15 * 60_000, Number(process.env.POORUP_SHUTDOWN_DRAIN_MS) || 30_000));
    const deadline = Date.now() + drainMs;
    deps.beginDrain({
      releaseId: process.env.POORUP_RELEASE_ID || deps.shutdownReleaseId,
      deadline,
      message: deps.shutdownMessage(signal),
      persist: false
    });
    waitForDrain(deadline);
  }
  process.once('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.once('SIGINT', () => gracefulShutdown('SIGINT'));
  process.on('uncaughtException', error => {
    console.error('UNCAUGHT EXCEPTION:', error);
    process.exit(1);
  });
  process.on('unhandledRejection', reason => {
    console.error('UNHANDLED REJECTION:', reason);
    process.exit(1);
  });
}
