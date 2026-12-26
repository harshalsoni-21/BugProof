import type { Prisma, PrismaClient } from "@prisma/client";
import { isValidStorageIdentifier } from "../evidence/storage.js";
import { EVIDENCE_CONTENT_TYPES, RUN_LIMITS, SCENARIO_CATALOG_VERSION, parseEvidenceType, parseResultStatus, parseRunStatus, parseScenarioIds, scenarioCatalog } from "./contracts.js";

export type CreateTestRunInput = {
  projectId: string;
  scenarioIds: unknown;
  executionStatus?: unknown;
};

export type PersistEvidenceInput = {
  runId: string;
  resultId: string;
  evidenceType: unknown;
  storageIdentifier: string;
  contentType: string;
  byteSize: number;
  createdAt?: Date;
  expiresAt?: Date;
};

export class RunRecordReferenceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RunRecordReferenceError";
  }
}

export function sanitizeFailureSummary(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") throw new TypeError("Failure summary must be a string or null.");
  const sanitized = value
    .replace(/https?:\/\/[^\s/@:]+:[^\s/@]+@/gi, "https://[REDACTED]@")
    .replace(/((?:password|passphrase|token|secret|cookie|authorization|api[_-]?key)\s*[:=]\s*)(?:"[^"\r\n]*"|'[^'\r\n]*'|[^\r\n]*)/gi, "$1[REDACTED]")
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .trim()
    .slice(0, RUN_LIMITS.maxFailureSummaryChars);
  return sanitized || null;
}

function validateFailureCode(value: string | null | undefined): string | null | undefined {
  if (value === undefined || value === null) return value;
  if (!/^[A-Za-z][A-Za-z0-9_.-]{0,63}$/.test(value)) throw new TypeError("Failure code is invalid.");
  return value;
}

function statusTimestamps(status: string): Pick<Prisma.TestRunUpdateInput, "startedAt" | "finishedAt"> {
  const now = new Date();
  if (status === "running") return { startedAt: now, finishedAt: null };
  if (status === "queued") return { startedAt: null, finishedAt: null };
  return { finishedAt: now };
}

function resultStatusTimestamps(status: string): Pick<Prisma.TestResultUpdateInput, "startedAt" | "finishedAt"> {
  const now = new Date();
  if (status === "running") return { startedAt: now, finishedAt: null };
  if (status === "pending") return { startedAt: null, finishedAt: null };
  return { finishedAt: now };
}

export class PrismaRunRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async create(input: CreateTestRunInput) {
    const scenarioIds = parseScenarioIds(input.scenarioIds);
    const executionStatus = parseRunStatus(input.executionStatus ?? "queued");
    return this.prisma.testRun.create({
      data: {
        projectId: input.projectId,
        executionStatus,
        scenarioCatalogVersion: SCENARIO_CATALOG_VERSION,
        results: {
          create: scenarioIds.map((scenarioId) => ({
            scenarioId,
            scenarioName: scenarioCatalog.find((scenario) => scenario.id === scenarioId)!.name,
            status: "pending",
          })),
        },
      },
      include: { results: true },
    });
  }

  async setRunStatus(runId: string, statusValue: unknown, failureCode?: string | null, failureSummary?: unknown) {
    const status = parseRunStatus(statusValue);
    const safeFailureCode = validateFailureCode(failureCode);
    return this.prisma.testRun.update({
      where: { id: runId },
      data: {
        executionStatus: status,
        ...statusTimestamps(status),
        ...(safeFailureCode === undefined ? {} : { failureCode: safeFailureCode }),
        ...(failureSummary === undefined ? {} : { failureSummary: sanitizeFailureSummary(failureSummary) }),
      },
    });
  }

  async setResultStatus(resultId: string, statusValue: unknown, failureCode?: string | null, failureSummary?: unknown) {
    const status = parseResultStatus(statusValue);
    const safeFailureCode = validateFailureCode(failureCode);
    return this.prisma.testResult.update({
      where: { id: resultId },
      data: {
        status,
        ...resultStatusTimestamps(status),
        ...(safeFailureCode === undefined ? {} : { failureCode: safeFailureCode }),
        ...(failureSummary === undefined ? {} : { failureSummary: sanitizeFailureSummary(failureSummary) }),
      },
    });
  }

  async addEvidence(input: PersistEvidenceInput) {
    const evidenceType = parseEvidenceType(input.evidenceType);
    if (!isValidStorageIdentifier(input.storageIdentifier)) throw new TypeError("Evidence storage identifier is invalid.");
    if (input.contentType !== EVIDENCE_CONTENT_TYPES[evidenceType]) throw new TypeError("Evidence content type does not match its type.");
    if (!Number.isSafeInteger(input.byteSize) || input.byteSize < 1 || input.byteSize > RUN_LIMITS.maxScreenshotBytes) {
      throw new RangeError("Evidence byte size is outside the configured limit.");
    }

    const createdAt = input.createdAt ?? new Date();
    const expiresAt = input.expiresAt ?? new Date(createdAt.getTime() + RUN_LIMITS.evidenceRetentionDays * 24 * 60 * 60 * 1_000);
    if (!Number.isFinite(createdAt.getTime()) || !Number.isFinite(expiresAt.getTime()) || expiresAt <= createdAt) {
      throw new TypeError("Evidence timestamps are invalid.");
    }

    const result = await this.prisma.testResult.findUnique({ where: { id: input.resultId }, select: { runId: true } });
    if (!result) throw new RunRecordReferenceError("Evidence result does not exist.");
    if (result.runId !== input.runId) throw new RunRecordReferenceError("Evidence run and result do not belong together.");

    return this.prisma.evidence.create({
      data: {
        runId: input.runId,
        resultId: input.resultId,
        evidenceType,
        storageIdentifier: input.storageIdentifier,
        contentType: input.contentType,
        byteSize: input.byteSize,
        createdAt,
        expiresAt,
      },
    });
  }
}
