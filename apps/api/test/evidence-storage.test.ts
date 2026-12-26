import { mkdtempSync, existsSync, rmSync, writeFileSync } from "node:fs";
import { lstat, mkdir, readdir, symlink, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { EvidenceStorage, EvidenceStorageError, isValidStorageIdentifier } from "../src/evidence/storage.js";

const testDirectory = mkdtempSync(join(tmpdir(), "bugproof-evidence-test-"));
const evidenceDirectory = join(testDirectory, "evidence");
const png = (payload = "sample"): Buffer => Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from(payload),
]);
const storageIdentifier = (digit: string): string => `evi_${digit.repeat(32)}.png`;

afterAll(() => {
  rmSync(testDirectory, { recursive: true, force: true });
  if (existsSync(testDirectory)) throw new Error(`Evidence test directory was not removed: ${testDirectory}`);
});

describe("evidence storage", () => {
  it("stores and retrieves a generated screenshot identifier and safe metadata", async () => {
    const now = new Date("2026-12-25T00:00:00.000Z");
    const storage = new EvidenceStorage({ directory: evidenceDirectory, clock: () => now });
    const contents = png();
    const metadata = await storage.store({ evidenceType: "screenshot", contentType: "image/png", data: contents });

    expect(isValidStorageIdentifier(metadata.storageIdentifier)).toBe(true);
    expect(metadata).toMatchObject({ evidenceType: "screenshot", contentType: "image/png", byteSize: contents.byteLength });
    expect(metadata.expiresAt.toISOString()).toBe("2027-01-24T00:00:00.000Z");
    expect(await storage.getMetadata(metadata.storageIdentifier)).toMatchObject({ storageIdentifier: metadata.storageIdentifier, byteSize: contents.byteLength });
    expect(await storage.read(metadata.storageIdentifier)).toEqual(contents);
  });

  it("rejects unapproved evidence types, content types, malformed PNG data, and oversized files", async () => {
    const storage = new EvidenceStorage({ directory: evidenceDirectory, maxFileBytes: 32, budgetBytes: 64 });
    await expect(storage.store({ evidenceType: "document" as "screenshot", contentType: "application/pdf", data: png() })).rejects.toMatchObject({ code: "INVALID_TYPE" });
    await expect(storage.store({ evidenceType: "screenshot", contentType: "image/jpeg", data: png() })).rejects.toMatchObject({ code: "INVALID_CONTENT_TYPE" });
    await expect(storage.store({ evidenceType: "screenshot", contentType: "image/png", data: Buffer.from("not a png") })).rejects.toMatchObject({ code: "INVALID_DATA" });
    await expect(storage.store({ evidenceType: "screenshot", contentType: "image/png", data: png("x".repeat(30)) })).rejects.toMatchObject({ code: "TOO_LARGE" });
  });

  it("enforces the total budget across concurrent writes", async () => {
    const directory = join(testDirectory, "budget");
    const storage = new EvidenceStorage({ directory, maxFileBytes: 16, budgetBytes: 16 });
    const secondStorage = new EvidenceStorage({ directory, maxFileBytes: 16, budgetBytes: 16 });
    const writes = await Promise.allSettled([
      storage.store({ evidenceType: "screenshot", contentType: "image/png", data: png() }),
      secondStorage.store({ evidenceType: "screenshot", contentType: "image/png", data: png() }),
    ]);
    expect(writes.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(writes.filter((result) => result.status === "rejected")).toHaveLength(1);
    const rejection = writes.find((result) => result.status === "rejected");
    expect(rejection?.status === "rejected" ? rejection.reason : undefined).toMatchObject({ code: "STORAGE_BUDGET_EXCEEDED" });
  });

  it("rejects traversal and malformed identifiers without exposing paths", async () => {
    const storage = new EvidenceStorage({ directory: evidenceDirectory });
    for (const value of ["../outside.png", "evi_../../secret.png", "", "evi_ABC.png"]) {
      await expect(storage.read(value)).rejects.toMatchObject({ code: "INVALID_IDENTIFIER" });
      await expect(storage.getMetadata(value)).rejects.toMatchObject({ code: "INVALID_IDENTIFIER" });
    }
  });

  it("publishes atomically and does not overwrite duplicate identifiers", async () => {
    const directory = join(testDirectory, "atomic");
    const identifier = storageIdentifier("a");
    const storage = new EvidenceStorage({ directory, identifierFactory: () => identifier, maxFileBytes: 1_024, budgetBytes: 1_024 });
    const original = png("original");
    const saved = await storage.store({ evidenceType: "screenshot", contentType: "image/png", data: original });
    expect(await readdir(directory)).toEqual([identifier]);

    await expect(storage.store({ evidenceType: "screenshot", contentType: "image/png", data: png("replacement") })).rejects.toMatchObject({ code: "IDENTIFIER_COLLISION" });
    expect(await storage.read(saved.storageIdentifier)).toEqual(original);
    expect(await readdir(directory)).toEqual([identifier]);
  });

  it("returns predictable missing-file results and removes only the selected valid file", async () => {
    const storage = new EvidenceStorage({ directory: evidenceDirectory });
    const identifier = storageIdentifier("b");
    expect(await storage.read(identifier)).toBeNull();
    expect(await storage.getMetadata(identifier)).toBeNull();
    expect(await storage.remove(identifier)).toBe(false);
    const saved = await storage.store({ evidenceType: "screenshot", contentType: "image/png", data: png() });
    expect(await storage.remove(saved.storageIdentifier)).toBe(true);
    expect(await storage.read(saved.storageIdentifier)).toBeNull();
  });

  it("cleans stale temporary and orphan files while preserving valid and recent files", async () => {
    const directory = join(testDirectory, "cleanup");
    const storage = new EvidenceStorage({ directory, maxFileBytes: 1_024, budgetBytes: 1_024 });
    const valid = await storage.store({ evidenceType: "screenshot", contentType: "image/png", data: png("valid") });
    const oldOrphan = storageIdentifier("c");
    const recentOrphan = storageIdentifier("d");
    const oldTemporary = `.${storageIdentifier("e")}.00000000000000000000000000000000.tmp`;
    const recentTemporary = `.${storageIdentifier("f")}.11111111111111111111111111111111.tmp`;
    await writeFile(join(directory, oldOrphan), png("old"));
    await writeFile(join(directory, recentOrphan), png("recent"));
    await writeFile(join(directory, oldTemporary), "partial");
    await writeFile(join(directory, recentTemporary), "partial");
    const now = Date.now();
    const oldTime = new Date(now - 10_000);
    const recentTime = new Date(now);
    await utimes(join(directory, oldOrphan), oldTime, oldTime);
    await utimes(join(directory, oldTemporary), oldTime, oldTime);
    await utimes(join(directory, recentOrphan), recentTime, recentTime);
    await utimes(join(directory, recentTemporary), recentTime, recentTime);

    const cleanup = await storage.cleanup(new Set([valid.storageIdentifier]), { now: new Date(now), orphanGraceMs: 1_000, temporaryGraceMs: 1_000 });
    expect(cleanup).toMatchObject({ temporaryFilesRemoved: 1, orphanFilesRemoved: 1 });
    expect(await storage.read(valid.storageIdentifier)).toEqual(png("valid"));
    expect(await lstat(join(directory, recentOrphan))).toBeDefined();
    expect(await lstat(join(directory, recentTemporary))).toBeDefined();
    await expect(lstat(join(directory, oldOrphan))).rejects.toMatchObject({ code: "ENOENT" });
    await expect(lstat(join(directory, oldTemporary))).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("rejects symlinked evidence paths and leaves symlinks untouched during cleanup", async (context) => {
    const directory = join(testDirectory, "symlinks");
    const outside = join(testDirectory, "outside.png");
    const identifier = storageIdentifier("9");
    writeFileSync(outside, png("outside"));
    await new EvidenceStorage({ directory }).initialize();
    try {
      await symlink(outside, join(directory, identifier), "file");
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && ["EPERM", "EACCES", "ENOSYS"].includes(String(error.code))) {
        context.skip("This Windows environment does not permit creating file symlinks for the test.");
        return;
      }
      throw error;
    }

    const storage = new EvidenceStorage({ directory });
    await expect(storage.read(identifier)).rejects.toMatchObject({ code: "STORAGE_FAILURE" });
    const cleanup = await storage.cleanup(new Set(), { now: new Date(Date.now() + 10_000), orphanGraceMs: 0 });
    expect(cleanup.orphanFilesRemoved).toBe(0);
    expect((await lstat(join(directory, identifier))).isSymbolicLink()).toBe(true);
  });

  it("rejects a symlinked configured evidence directory", async (context) => {
    const target = join(testDirectory, "junction-target");
    const junction = join(testDirectory, "junction-root");
    await mkdir(target, { recursive: true });
    try {
      await symlink(target, junction, "junction");
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && ["EPERM", "EACCES", "ENOSYS"].includes(String(error.code))) {
        context.skip("This Windows environment does not permit creating directory junctions for the test.");
        return;
      }
      throw error;
    }
    await expect(new EvidenceStorage({ directory: junction }).initialize()).rejects.toMatchObject({ code: "STORAGE_FAILURE" });
  });

  it("reports a configured path that is a file as a storage failure", async () => {
    const filePath = join(testDirectory, "not-a-directory");
    writeFileSync(filePath, "x");
    const storage = new EvidenceStorage({ directory: filePath });
    await expect(storage.initialize()).rejects.toBeInstanceOf(EvidenceStorageError);
  });
});
