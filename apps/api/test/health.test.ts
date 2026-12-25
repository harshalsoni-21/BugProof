import { describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";

describe("GET /health", () => {
  it("returns a successful health response", async () => {
    const app = buildApp();
    const response = await app.inject({ method: "GET", url: "/health" });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: "ok", service: "bugproof-api" });
    await app.close();
  });
});

describe("structured error handling", () => {
  it("preserves a safe 400 status without exposing error details", async () => {
    const app = buildApp();
    app.get("/review/client-error", async () => {
      const error = new Error("private input detail") as Error & { statusCode: number };
      error.statusCode = 400;
      throw error;
    });

    try {
      const response = await app.inject({ method: "GET", url: "/review/client-error" });

      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({
        error: { code: "BAD_REQUEST", message: "The request could not be processed." },
      });
      expect(response.body).not.toContain("private input detail");
    } finally {
      await app.close();
    }
  });

  it("returns a generic 500 response for unexpected errors", async () => {
    const app = buildApp();
    app.get("/review/server-error", async () => {
      throw new Error("private database detail");
    });

    try {
      const response = await app.inject({ method: "GET", url: "/review/server-error" });

      expect(response.statusCode).toBe(500);
      expect(response.json()).toEqual({
        error: { code: "INTERNAL_SERVER_ERROR", message: "An unexpected server error occurred." },
      });
      expect(response.body).not.toContain("private database detail");
      expect(response.body).not.toContain("stack");
    } finally {
      await app.close();
    }
  });
});
