-- CreateTable
CREATE TABLE "TestRun" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "executionStatus" TEXT NOT NULL DEFAULT 'queued',
    "aggregateOutcome" TEXT,
    "scenarioCatalogVersion" TEXT NOT NULL DEFAULT 'v1',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" DATETIME,
    "finishedAt" DATETIME,
    "failureCode" TEXT,
    "failureSummary" TEXT,
    CONSTRAINT "TestRun_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "TestResult" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "runId" TEXT NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "scenarioName" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "startedAt" DATETIME,
    "finishedAt" DATETIME,
    "failureCode" TEXT,
    "failureSummary" TEXT,
    CONSTRAINT "TestResult_runId_fkey" FOREIGN KEY ("runId") REFERENCES "TestRun" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Evidence" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "runId" TEXT NOT NULL,
    "resultId" TEXT NOT NULL,
    "evidenceType" TEXT NOT NULL,
    "storageIdentifier" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "byteSize" INTEGER NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" DATETIME NOT NULL,
    CONSTRAINT "Evidence_runId_fkey" FOREIGN KEY ("runId") REFERENCES "TestRun" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Evidence_resultId_fkey" FOREIGN KEY ("resultId") REFERENCES "TestResult" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "TestRun_projectId_createdAt_idx" ON "TestRun"("projectId", "createdAt");
CREATE INDEX "TestRun_executionStatus_createdAt_idx" ON "TestRun"("executionStatus", "createdAt");
CREATE UNIQUE INDEX "TestResult_runId_scenarioId_key" ON "TestResult"("runId", "scenarioId");
CREATE INDEX "TestResult_runId_status_idx" ON "TestResult"("runId", "status");
CREATE UNIQUE INDEX "Evidence_resultId_key" ON "Evidence"("resultId");
CREATE UNIQUE INDEX "Evidence_storageIdentifier_key" ON "Evidence"("storageIdentifier");
CREATE INDEX "Evidence_runId_idx" ON "Evidence"("runId");
CREATE INDEX "Evidence_expiresAt_idx" ON "Evidence"("expiresAt");
