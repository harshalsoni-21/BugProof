import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app.js";
import { registerGracefulShutdown } from "../src/lifecycle.js";

describe("API graceful shutdown", () => {
  it("closes Fastify and disconnects Prisma once on SIGTERM", async () => {
    const app = buildApp();
    const signalProcess = Object.assign(new EventEmitter(), { exitCode: undefined as number | undefined });
    const disconnect = vi.fn(async () => undefined);
    const shutdown = registerGracefulShutdown(app, disconnect, signalProcess);
    await app.listen({ host: "127.0.0.1", port: 0 });

    try {
      signalProcess.emit("SIGTERM");
      signalProcess.emit("SIGINT");
      await shutdown();

      expect(app.server.listening).toBe(false);
      expect(disconnect).toHaveBeenCalledTimes(1);
      expect(signalProcess.exitCode).toBe(143);
      expect(signalProcess.listenerCount("SIGINT")).toBe(0);
      expect(signalProcess.listenerCount("SIGTERM")).toBe(0);
    } finally {
      await shutdown();
    }
  });

  it("disconnects after startup failure even when the app never listened", async () => {
    const app = buildApp();
    const signalProcess = Object.assign(new EventEmitter(), { exitCode: undefined as number | undefined });
    const disconnect = vi.fn(async () => undefined);
    const shutdown = registerGracefulShutdown(app, disconnect, signalProcess);

    try {
      await shutdown();

      expect(app.server.listening).toBe(false);
      expect(disconnect).toHaveBeenCalledTimes(1);
    } finally {
      await shutdown();
    }
  });
});
