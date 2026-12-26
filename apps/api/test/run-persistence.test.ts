import { PrismaClient } from "@prisma/client";
import { execFileSync } from "node:child_process";
import { closeSync, existsSync, mkdtempSync, openSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve, sep } from "node:path";
import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { EVIDENCE_CONTENT_TYPES, RUN_LIMITS } from "../src/runs/contracts.js";
import { PrismaRunRepository, RunRecordReferenceError, sanitizeFailureSummary } from "../src/runs/prisma-repository.js";

const testDirectory = mkdtempSync(join(tmpdir(), "bugproof-run-api-test-"));
const testDatabasePath = join(testDirectory, "runs.sqlite");
const relativeDatabasePath = relative(resolve("prisma"), testDatabasePath)
  .split(sep)
  .map((part) => encodeURIComponent(part))
  .join("/");
const datasourceUrl = `file:${relativeDatabasePath}`;
const prismaCliPath = resolve("../../node_modules/prisma/build/index.js");
const prisma = new PrismaClient({ datasourceUrl });
const repository = new PrismaRunRepository(prisma);

beforeAll(() => {
  closeSync(openSync(testDatabasePath, "wx"));
  execFileSync(process.execPath, [prismaCliPath, "migrate", "deploy", "--schema", "prisma/schema.prisma"], {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL: datasourceUrl },
    encoding: "utf8",
    stdio: "pipe",
  });
});

afterAll(async () => {
  try {
    await prisma.$disconnect();
  } finally {
    rmSync(testDirectory, { recursive: true, force: true });
    if (existsSync(testDirectory)) throw new Error(`Run test database directory was not removed: ${testDirectory}`);
  }
});

async function createProject(name = `Project-${randomBytes(4).toString("hex")}`) {
  return prisma.project.create({ data: { name, baseUrl: "https://example.test", description: "test project" } });
}

function evidenceIdentifier(): string {
  return `evi_${randomBytes(16).toString("hex")}.png`;
}

describe("run persistence foundation", () => {
  it("applies the additive migrations to an isolated SQLite database and persists relations", async () => {
    const project = await createProject();
    const run = await repository.create({ projectId: project.id, scenarioIds: ["homepage-loads", "missing-element"] });
    expect(run).toMatchObject({ projectId: project.id, executionStatus: "queued", scenarioCatalogVersion: "v1" });
    expect(run.results).toHaveLength(2);
    expect(run.results.map(({ scenarioId, status }) => [scenarioId, status])).toEqual([
      ["homepage-loads", "pending"],
      ["missing-element", "pending"],
    ]);

    const moved = await repository.setRunStatus(run.id, "running");
    expect(moved.startedAt).toBeInstanceOf(Date);
    const completed = await repository.setRunStatus(run.id, "completed");
    expect(completed.finishedAt).toBeInstanceOf(Date);
    const failedResult = await repository.setResultStatus(run.results[1]!.id, "failed", "assertion_failed", "expected marker missing");
    expect(failedResult).toMatchObject({ status: "failed", failureCode: "assertion_failed", failureSummary: "expected marker missing" });

    const persisted = await prisma.testRun.findUnique({ where: { id: run.id }, include: { project: true, results: true } });
    expect(persisted?.project.id).toBe(project.id);
    expect(persisted?.results).toHaveLength(2);
  });

  it("rejects unknown scenarios, invalid statuses, duplicate scenario IDs, and missing project references", async () => {
    const project = await createProject();
    const run = await repository.create({ projectId: project.id, scenarioIds: ["homepage-loads"] });
    await expect(repository.create({ projectId: project.id, scenarioIds: ["external-target"] })).rejects.toThrow();
    await expect(repository.create({ projectId: project.id, scenarioIds: ["homepage-loads", "homepage-loads"] })).rejects.toThrow();
    await expect(repository.create({ projectId: project.id, scenarioIds: ["homepage-loads"], executionStatus: "invented" })).rejects.toThrow();
    await expect(repository.setRunStatus(run.id, "executing_browser")).rejects.toThrow();
    await expect(repository.setResultStatus(run.results[0]!.id, "succeeded_maybe")).rejects.toThrow();
    await expect(repository.create({ projectId: "missing-project-id", scenarioIds: ["homepage-loads"] })).rejects.toThrow();
    await expect(repository.setRunStatus(run.id, "failed", "invalid code with spaces")).rejects.toThrow();
  });

  it("stores only bounded sanitized failure summaries", async () => {
    const project = await createProject();
    const run = await repository.create({ projectId: project.id, scenarioIds: ["homepage-loads"] });
    const summary = await repository.setRunStatus(run.id, "failed", "runner.failed", "https://alice:pw@example.test/ token=hidden-value\ncontinued");
    expect(summary.failureSummary).not.toContain("alice");
    expect(summary.failureSummary).not.toContain("pw@");
    expect(summary.failureSummary).not.toContain("hidden-value");
    expect(summary.failureSummary).toContain("[REDACTED]");
    expect(sanitizeFailureSummary("x".repeat(RUN_LIMITS.maxFailureSummaryChars + 20))).toHaveLength(RUN_LIMITS.maxFailureSummaryChars);
  });

  it("persists evidence metadata against both its run and result", async () => {
    const project = await createProject();
    const run = await repository.create({ projectId: project.id, scenarioIds: ["homepage-loads"] });
    const result = run.results[0]!;
    const createdAt = new Date("2026-12-25T01:00:00.000Z");
    const evidence = await repository.addEvidence({
      runId: run.id,
      resultId: result.id,
      evidenceType: "screenshot",
      storageIdentifier: evidenceIdentifier(),
      contentType: EVIDENCE_CONTENT_TYPES.screenshot,
      byteSize: 128,
      createdAt,
    });
    expect(evidence).toMatchObject({ runId: run.id, resultId: result.id, evidenceType: "screenshot", contentType: "image/png", byteSize: 128 });
    expect(evidence.expiresAt.getTime() - evidence.createdAt.getTime()).toBe(RUN_LIMITS.evidenceRetentionDays * 24 * 60 * 60 * 1_000);

    const persistedRun = await prisma.testRun.findUnique({ where: { id: run.id }, include: { evidence: true, results: { include: { evidence: true } } } });
    expect(persistedRun?.evidence[0]?.id).toBe(evidence.id);
    expect(persistedRun?.results[0]?.evidence?.id).toBe(evidence.id);
  });

  it("rejects invalid evidence metadata, missing references, and a result from another run", async () => {
    const project = await createProject();
    const runA = await repository.create({ projectId: project.id, scenarioIds: ["homepage-loads"] });
    const runB = await repository.create({ projectId: project.id, scenarioIds: ["missing-element"] });
    const resultA = runA.results[0]!;
    const base = {
      runId: runA.id,
      resultId: resultA.id,
      evidenceType: "screenshot",
      storageIdentifier: evidenceIdentifier(),
      contentType: "image/png",
      byteSize: 128,
    };

    await expect(repository.addEvidence({ ...base, evidenceType: "html" })).rejects.toThrow();
    await expect(repository.addEvidence({ ...base, contentType: "text/html" })).rejects.toThrow();
    await expect(repository.addEvidence({ ...base, byteSize: RUN_LIMITS.maxScreenshotBytes + 1 })).rejects.toThrow();
    await expect(repository.addEvidence({ ...base, runId: runB.id })).rejects.toBeInstanceOf(RunRecordReferenceError);
    await expect(repository.addEvidence({ ...base, resultId: "missing-result" })).rejects.toBeInstanceOf(RunRecordReferenceError);
  });

  it("enforces uniqueness and foreign-key deletion behavior", async () => {
    const project = await createProject();
    const run = await repository.create({ projectId: project.id, scenarioIds: ["homepage-loads"] });
    const result = run.results[0]!;
    const input = {
      runId: run.id,
      resultId: result.id,
      evidenceType: "screenshot",
      storageIdentifier: evidenceIdentifier(),
      contentType: "image/png",
      byteSize: 10,
    };
    await repository.addEvidence(input);
    await expect(repository.addEvidence({ ...input, storageIdentifier: evidenceIdentifier() })).rejects.toThrow();
    await expect(prisma.project.delete({ where: { id: project.id } })).rejects.toThrow();
    await prisma.testRun.delete({ where: { id: run.id } });
    expect(await prisma.testResult.findUnique({ where: { id: result.id } })).toBeNull();
    expect(await prisma.evidence.findUnique({ where: { storageIdentifier: input.storageIdentifier } })).toBeNull();
  });
});
