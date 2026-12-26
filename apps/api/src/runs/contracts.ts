import { z } from "zod";

export const FIXTURE_HOST = "127.0.0.1" as const;
export const FIXTURE_PORT = 4317 as const;
export const FIXTURE_ORIGIN = `http://${FIXTURE_HOST}:${FIXTURE_PORT}` as const;
export const FIXTURE_RESPONSE_DELAY_MS = 5_000 as const;

export const RUN_STATUSES = ["queued", "running", "completed", "failed", "timed_out"] as const;
export type RunStatus = (typeof RUN_STATUSES)[number];
export const runStatusSchema = z.enum(RUN_STATUSES);
export function parseRunStatus(value: unknown): RunStatus { return runStatusSchema.parse(value); }

export const RESULT_STATUSES = ["pending", "running", "passed", "failed", "timed_out", "skipped"] as const;
export type ResultStatus = (typeof RESULT_STATUSES)[number];
export const resultStatusSchema = z.enum(RESULT_STATUSES);
export function parseResultStatus(value: unknown): ResultStatus { return resultStatusSchema.parse(value); }

export const EVIDENCE_TYPES = ["screenshot"] as const;
export type EvidenceType = (typeof EVIDENCE_TYPES)[number];
export const evidenceTypeSchema = z.enum(EVIDENCE_TYPES);
export function parseEvidenceType(value: unknown): EvidenceType { return evidenceTypeSchema.parse(value); }
export const EVIDENCE_CONTENT_TYPES: Readonly<Record<EvidenceType, "image/png">> = { screenshot: "image/png" };
export const SCENARIO_CATALOG_VERSION = "v1" as const;

export const RUN_LIMITS = {
  maxQueuedRuns: 5,
  maxScenariosPerRun: 3,
  runTimeoutMs: 10_000,
  navigationTimeoutMs: 2_000,
  screenshotTimeoutMs: 1_000,
  maxFailureSummaryChars: 1_000,
  viewportWidth: 1_280,
  viewportHeight: 800,
  maxScreenshotBytes: 2 * 1_024 * 1_024,
  evidenceBudgetBytes: 100 * 1_024 * 1_024,
  evidenceRetentionDays: 30,
} as const;

export const scenarioCatalog = [
  {
    id: "homepage-loads",
    name: "Homepage loads",
    description: "Checks the fixture homepage title, heading, and visible marker.",
    path: "/",
    assertions: ["title: BugProof fixture", "heading: Fixture homepage", "visible: homepage-marker"],
    expectedOutcome: "passed",
    navigationTimeoutMs: RUN_LIMITS.navigationTimeoutMs,
    assertionTimeoutMs: RUN_LIMITS.navigationTimeoutMs,
    evidenceRequired: true,
  },
  {
    id: "missing-element",
    name: "Missing element",
    description: "Confirms a missing fixture element produces a deterministic assertion failure.",
    path: "/missing-element",
    assertions: ["visible: expected-element (intentionally absent)"],
    expectedOutcome: "failed",
    navigationTimeoutMs: RUN_LIMITS.navigationTimeoutMs,
    assertionTimeoutMs: 750,
    evidenceRequired: true,
  },
  {
    id: "slow-page-timeout",
    name: "Slow page timeout",
    description: "Confirms the five-second fixture response exceeds the one-second navigation limit.",
    path: "/slow-page",
    assertions: ["navigation completes within 1000 ms (expected timeout)"],
    expectedOutcome: "timed_out",
    navigationTimeoutMs: 1_000,
    assertionTimeoutMs: RUN_LIMITS.navigationTimeoutMs,
    evidenceRequired: true,
  },
] as const;

export type ScenarioDefinition = (typeof scenarioCatalog)[number];
export type ScenarioId = ScenarioDefinition["id"];

const scenarioIdSchema = z.enum(scenarioCatalog.map((scenario) => scenario.id) as [ScenarioId, ...ScenarioId[]]);
const scenarioIdsSchema = z.array(scenarioIdSchema)
  .min(1, "Select at least one scenario.")
  .max(RUN_LIMITS.maxScenariosPerRun, `Select no more than ${RUN_LIMITS.maxScenariosPerRun} scenarios.`)
  .refine((ids) => new Set(ids).size === ids.length, "Scenario IDs must be unique.");

export function parseScenarioId(value: unknown): ScenarioId {
  return scenarioIdSchema.parse(value);
}

export function parseScenarioIds(value: unknown): ScenarioId[] {
  return scenarioIdsSchema.parse(value);
}
