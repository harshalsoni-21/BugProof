import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";

const apiEnvironmentDirectory = fileURLToPath(new URL("../api/", import.meta.url));

function getApiTarget(mode: string): string {
  const env = loadEnv(mode, apiEnvironmentDirectory, "");
  const host = env.API_HOST ?? "127.0.0.1";
  const rawPort = env.API_PORT ?? "4100";
  const port = Number(rawPort);

  if (host !== "127.0.0.1" && host !== "::1") {
    throw new Error("API_HOST must be 127.0.0.1 or ::1 for local development.");
  }
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    throw new Error("API_PORT must be an integer between 1024 and 65535.");
  }

  const targetHost = host === "::1" ? `[${host}]` : host;
  return `http://${targetHost}:${port}`;
}

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    proxy: {
      "/api": {
        target: getApiTarget(mode),
        rewrite: (path) => path === "/api/health" ? "/health" : path,
      },
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: "./src/test/setup.ts",
  },
}));
