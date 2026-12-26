import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { FIXTURE_HOST, FIXTURE_PORT, FIXTURE_RESPONSE_DELAY_MS } from "../runs/contracts.js";

const HOMEPAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>BugProof fixture</title></head><body><main><h1>Fixture homepage</h1><p data-testid="homepage-marker">This is the local BugProof test fixture.</p></main></body></html>`;
const MISSING_ELEMENT_PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>BugProof fixture</title></head><body><main><h1>Missing element fixture</h1><p>The expected test element is intentionally absent.</p></main></body></html>`;
const SLOW_PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>BugProof fixture</title></head><body><main><h1>Slow page fixture</h1><p>The deterministic delayed response completed.</p></main></body></html>`;
const ALLOWED_PATHS = new Set(["/", "/missing-element", "/slow-page"]);

function sendHtml(response: ServerResponse, html: string): void {
  if (response.destroyed) return;
  response.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
  response.end(html);
}

function sendText(response: ServerResponse, statusCode: number, message: string, headers: Record<string, string> = {}): void {
  if (response.destroyed) return;
  response.writeHead(statusCode, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", ...headers });
  response.end(message);
}

function getRequestPath(request: IncomingMessage): string | null {
  return request.url ?? null;
}

export class FixtureServer {
  private readonly server: Server;
  private readonly delayTimers = new Set<ReturnType<typeof setTimeout>>();
  private closePromise: Promise<void> | undefined;
  private listening = false;

  constructor() {
    this.server = createServer((request, response) => this.handleRequest(request, response));
  }

  get address(): AddressInfo | null {
    const address = this.server.address();
    return address && typeof address !== "string" ? address : null;
  }

  get activeDelayCount(): number {
    return this.delayTimers.size;
  }

  async start(): Promise<void> {
    if (this.listening) throw new Error("Fixture server is already listening.");
    this.closePromise = undefined;

    await new Promise<void>((resolve, reject) => {
      const onError = (error: Error): void => {
        this.server.off("listening", onListening);
        reject(new Error(`Fixture server could not bind to ${FIXTURE_HOST}:${FIXTURE_PORT}; the port may be occupied.`, { cause: error }));
      };
      const onListening = (): void => {
        this.server.off("error", onError);
        const actual = this.address;
        if (!actual || actual.address !== FIXTURE_HOST || actual.port !== FIXTURE_PORT || actual.family !== "IPv4") {
          void this.close().finally(() => reject(new Error(`Fixture server bound to an unexpected address; expected ${FIXTURE_HOST}:${FIXTURE_PORT} over IPv4.`)));
          return;
        }
        this.listening = true;
        resolve();
      };

      this.server.once("error", onError);
      this.server.once("listening", onListening);
      try {
        this.server.listen({ host: FIXTURE_HOST, port: FIXTURE_PORT, exclusive: true });
      } catch (error) {
        this.server.off("error", onError);
        this.server.off("listening", onListening);
        reject(new Error(`Fixture server could not bind to ${FIXTURE_HOST}:${FIXTURE_PORT}.`, { cause: error }));
      }
    });
  }

  close(): Promise<void> {
    if (this.closePromise) return this.closePromise;
    this.clearDelayTimers();

    if (!this.server.listening) {
      this.listening = false;
      return Promise.resolve();
    }

    this.closePromise = new Promise<void>((resolve, reject) => {
      this.server.close((error) => {
        this.listening = false;
        if (error) reject(error);
        else resolve();
      });
      this.server.closeAllConnections();
    });
    return this.closePromise;
  }

  private clearDelayTimers(): void {
    for (const timer of this.delayTimers) clearTimeout(timer);
    this.delayTimers.clear();
  }

  private handleRequest(request: IncomingMessage, response: ServerResponse): void {
    const path = getRequestPath(request);
    if (!path || !ALLOWED_PATHS.has(path)) {
      sendText(response, 404, "Not Found");
      return;
    }
    if (request.method !== "GET") {
      request.resume();
      sendText(response, 405, "Method Not Allowed", { allow: "GET" });
      return;
    }

    if (path === "/") {
      sendHtml(response, HOMEPAGE);
      return;
    }
    if (path === "/missing-element") {
      sendHtml(response, MISSING_ELEMENT_PAGE);
      return;
    }

    const timer = setTimeout(() => {
      this.delayTimers.delete(timer);
      sendHtml(response, SLOW_PAGE);
    }, FIXTURE_RESPONSE_DELAY_MS);
    this.delayTimers.add(timer);

    const cancelDelay = (): void => {
      if (this.delayTimers.delete(timer)) clearTimeout(timer);
    };
    request.once("aborted", cancelDelay);
    response.once("close", () => {
      if (!response.writableEnded) cancelDelay();
    });
  }
}
