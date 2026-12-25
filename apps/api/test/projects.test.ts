import { PrismaClient } from "@prisma/client";
import { mkdtempSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve, sep } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { PrismaProjectRepository } from "../src/projects/prisma-repository.js";

const testDirectory = mkdtempSync(join(tmpdir(), "bugproof-project-api-test-"));
const testDatabasePath = join(testDirectory, "projects.sqlite");
const relativeDatabasePath = relative(resolve("prisma"), testDatabasePath)
  .split(sep)
  .map((part) => encodeURIComponent(part))
  .join("/");
const prisma = new PrismaClient({ datasourceUrl: `file:${relativeDatabasePath}` });
const app = buildApp(new PrismaProjectRepository(prisma));

beforeAll(async () => {
  await prisma.$executeRawUnsafe(`CREATE TABLE "Project" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "baseUrl" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
  )`);
  await prisma.$executeRawUnsafe(`CREATE UNIQUE INDEX "Project_name_key" ON "Project"("name")`);
});

afterAll(async () => {
  try {
    await app.close();
  } finally {
    try {
      await prisma.$disconnect();
    } finally {
      rmSync(testDirectory, { recursive: true, force: true });
      if (existsSync(testDirectory)) throw new Error(`Test database directory was not removed: ${testDirectory}`);
    }
  }
});

describe("project API", () => {
  it("creates projects, lists persisted records, and retrieves details", async () => {
    const created = await app.inject({ method: "POST", url: "/api/projects", payload: { name: "Example", baseUrl: "https://example.com", description: "Owned site" } });
    expect(created.statusCode).toBe(201);
    const project = created.json().data;
    expect(project).toMatchObject({ name: "Example", baseUrl: "https://example.com", description: "Owned site" });

    const listing = await app.inject({ method: "GET", url: "/api/projects" });
    expect(listing.statusCode).toBe(200);
    expect(listing.json().data).toHaveLength(1);
    expect(listing.json().data[0].id).toBe(project.id);

    const detail = await app.inject({ method: "GET", url: `/api/projects/${project.id}` });
    expect(detail.statusCode).toBe(200);
    expect(detail.json().data).toMatchObject({ id: project.id, name: "Example" });
  });

  it("returns 404 for a missing project", async () => {
    const response = await app.inject({ method: "GET", url: "/api/projects/missing" });
    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error: { code: "PROJECT_NOT_FOUND", message: "Project not found." } });
  });

  it("returns a consistent conflict response for duplicate names", async () => {
    const response = await app.inject({ method: "POST", url: "/api/projects", payload: { name: "Example", baseUrl: "https://other.example" } });
    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({ error: { code: "CONFLICT", message: "A project with these details already exists." } });
  });

  it.each([
    { name: "", baseUrl: "https://example.org" },
    { name: " ", baseUrl: "https://example.org" },
    { name: "Good", baseUrl: "not-a-url" },
    { name: "Good", baseUrl: "ftp://example.org" },
    { name: "Good", baseUrl: "https://user:pass@example.org" },
  ])("rejects invalid project input with a consistent 400", async (payload) => {
    const response = await app.inject({ method: "POST", url: "/api/projects", payload });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: { code: "VALIDATION_ERROR", message: "Project details are invalid." } });
  });
});
