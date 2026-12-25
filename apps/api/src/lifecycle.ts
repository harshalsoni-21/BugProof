import type { FastifyInstance } from "fastify";

type ShutdownSignal = "SIGINT" | "SIGTERM";
type ShutdownProcess = {
  on(signal: ShutdownSignal, listener: () => void): unknown;
  off(signal: ShutdownSignal, listener: () => void): unknown;
  exitCode?: string | number | null;
};

export function registerGracefulShutdown(
  app: FastifyInstance,
  disconnect: () => Promise<void>,
  signalProcess: ShutdownProcess = process,
): () => Promise<void> {
  let disconnectPromise: Promise<void> | undefined;
  let shutdownPromise: Promise<void> | undefined;
  let appClosed = false;

  const disconnectOnce = (): Promise<void> => {
    disconnectPromise ??= Promise.resolve().then(disconnect);
    return disconnectPromise;
  };

  const onSigint = (): void => {
    if (!shutdownPromise) signalProcess.exitCode = 130;
    void shutdown();
  };
  const onSigterm = (): void => {
    if (!shutdownPromise) signalProcess.exitCode = 143;
    void shutdown();
  };

  app.addHook("onClose", async () => {
    appClosed = true;
    signalProcess.off("SIGINT", onSigint);
    signalProcess.off("SIGTERM", onSigterm);
    await disconnectOnce();
  });

  const shutdown = (): Promise<void> => {
    if (shutdownPromise) return shutdownPromise;
    if (appClosed) return disconnectOnce();

    shutdownPromise = (async () => {
      try {
        await app.close();
      } catch (error) {
        app.log.error({ err: error }, "API shutdown failed while closing Fastify");
        signalProcess.exitCode = 1;
      }

      try {
        await disconnectOnce();
      } catch (error) {
        app.log.error({ err: error }, "API shutdown failed while disconnecting Prisma");
        signalProcess.exitCode = 1;
      }
    })();
    return shutdownPromise;
  };

  signalProcess.on("SIGINT", onSigint);
  signalProcess.on("SIGTERM", onSigterm);
  return shutdown;
}
