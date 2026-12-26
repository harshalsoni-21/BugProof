import { request } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FixtureServer } from "../src/fixture/server.js";
import { FIXTURE_HOST, FIXTURE_ORIGIN, FIXTURE_PORT, FIXTURE_RESPONSE_DELAY_MS } from "../src/runs/contracts.js";

const fixture = new FixtureServer();

async function get(path: string, method = "GET"): Promise<{ status: number; body: string; allow: string | undefined }> {
  return new Promise((resolve, reject) => {
    const req = request(`${FIXTURE_ORIGIN}${path}`, { method }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (chunk: Buffer) => chunks.push(chunk));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString("utf8"), allow: res.headers.allow }));
    });
    req.once("error", reject);
    req.end();
  });
}

beforeAll(async () => fixture.start());
afterAll(async () => fixture.close());

describe("local fixture server", () => {
  it("binds to the exact IPv4 loopback address and port", () => {
    expect(fixture.address).toMatchObject({ address: FIXTURE_HOST, port: FIXTURE_PORT, family: "IPv4" });
  });

  it("fails startup when the required port is occupied", async () => {
    const second = new FixtureServer();
    await expect(second.start()).rejects.toThrow(`could not bind to ${FIXTURE_HOST}:${FIXTURE_PORT}`);
    await second.close();
    expect(fixture.address?.port).toBe(FIXTURE_PORT);
  });

  it("serves the expected homepage content", async () => {
    const response = await get("/");
    expect(response.status).toBe(200);
    expect(response.body).toContain("<title>BugProof fixture</title>");
    expect(response.body).toContain("<h1>Fixture homepage</h1>");
    expect(response.body).toContain('data-testid="homepage-marker"');
  });

  it("serves the missing-element fixture without the expected element", async () => {
    const response = await get("/missing-element");
    expect(response.status).toBe(200);
    expect(response.body).toContain("<h1>Missing element fixture</h1>");
    expect(response.body).not.toContain('data-testid="expected-element"');
  });

  it("delays the slow-page response for five seconds", async () => {
    const startedAt = Date.now();
    const response = await get("/slow-page");
    const elapsed = Date.now() - startedAt;
    expect(response.status).toBe(200);
    expect(response.body).toContain("<h1>Slow page fixture</h1>");
    expect(elapsed).toBeGreaterThanOrEqual(FIXTURE_RESPONSE_DELAY_MS - 150);
    expect(elapsed).toBeLessThan(FIXTURE_RESPONSE_DELAY_MS + 2_000);
    expect(fixture.activeDelayCount).toBe(0);
  }, 8_000);

  it("cancels the slow-route timer when the client disconnects", async () => {
    await new Promise<void>((resolve, reject) => {
      const req = request(`${FIXTURE_ORIGIN}/slow-page`);
      req.once("error", (error) => {
        if ((error as NodeJS.ErrnoException).code === "ECONNRESET") resolve();
        else reject(error);
      });
      req.end();
      setTimeout(() => req.destroy(), 30);
    });
    await expect.poll(() => fixture.activeDelayCount).toBe(0);
  });

  it("returns fixed 404 and 405 responses", async () => {
    const unknown = await get("/not-a-fixture-route");
    expect(unknown).toMatchObject({ status: 404, body: "Not Found" });

    const unsupportedMethod = await get("/", "POST");
    expect(unsupportedMethod).toMatchObject({ status: 405, body: "Method Not Allowed", allow: "GET" });
  });

  it("shuts down and can repeatedly bind and release without retaining timers", async () => {
    await fixture.close();
    expect(fixture.address).toBeNull();
    expect(fixture.activeDelayCount).toBe(0);
    for (let index = 0; index < 3; index += 1) {
      await fixture.start();
      expect(fixture.address).toMatchObject({ address: FIXTURE_HOST, port: FIXTURE_PORT });
      await fixture.close();
      expect(fixture.address).toBeNull();
      expect(fixture.activeDelayCount).toBe(0);
    }
  });
});
