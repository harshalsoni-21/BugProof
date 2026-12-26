import { randomBytes, randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { link, lstat, mkdir, open, readdir, realpath, unlink } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { EVIDENCE_CONTENT_TYPES, RUN_LIMITS, parseEvidenceType, type EvidenceType } from "../runs/contracts.js";

const STORAGE_IDENTIFIER_PATTERN = /^evi_[a-f0-9]{32}\.png$/;
const TEMPORARY_FILE_PATTERN = /^\.evi_[a-f0-9]{32}\.png\.[a-f0-9]{32}\.tmp$/;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const DEFAULT_ORPHAN_GRACE_MS = 24 * 60 * 60 * 1_000;
const DEFAULT_TEMPORARY_GRACE_MS = 60 * 60 * 1_000;
const directoryOperationTails = new Map<string, Promise<void>>();

export type EvidenceStorageErrorCode =
  | "INVALID_TYPE"
  | "INVALID_CONTENT_TYPE"
  | "INVALID_DATA"
  | "TOO_LARGE"
  | "STORAGE_BUDGET_EXCEEDED"
  | "INVALID_IDENTIFIER"
  | "IDENTIFIER_COLLISION"
  | "NOT_FOUND"
  | "STORAGE_FAILURE";

export class EvidenceStorageError extends Error {
  constructor(readonly code: EvidenceStorageErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "EvidenceStorageError";
  }
}

export type EvidenceMetadata = {
  storageIdentifier: string;
  evidenceType: EvidenceType;
  contentType: "image/png";
  byteSize: number;
  createdAt: Date;
  expiresAt: Date;
};

export type StoreEvidenceInput = {
  evidenceType: EvidenceType;
  contentType: string;
  data: Uint8Array;
};

export type EvidenceStorageOptions = {
  directory: string;
  maxFileBytes?: number;
  budgetBytes?: number;
  retentionDays?: number;
  identifierFactory?: () => string;
  clock?: () => Date;
};

export type EvidenceCleanupResult = {
  temporaryFilesRemoved: number;
  orphanFilesRemoved: number;
  bytesRemoved: number;
};

export function isValidStorageIdentifier(value: unknown): value is string {
  return typeof value === "string" && STORAGE_IDENTIFIER_PATTERN.test(value);
}

function asStorageError(error: unknown, message: string): EvidenceStorageError {
  return error instanceof EvidenceStorageError
    ? error
    : new EvidenceStorageError("STORAGE_FAILURE", message, { cause: error });
}

export class EvidenceStorage {
  private readonly configuredDirectory: string;
  private readonly maxFileBytes: number;
  private readonly budgetBytes: number;
  private readonly retentionDays: number;
  private readonly identifierFactory: () => string;
  private readonly clock: () => Date;
  private rootDirectory: string;
  private initialization: Promise<void> | undefined;

  constructor(options: EvidenceStorageOptions) {
    if (!options.directory.trim()) throw new Error("An evidence directory must be configured.");
    this.configuredDirectory = resolve(options.directory);
    this.rootDirectory = this.configuredDirectory;
    this.maxFileBytes = options.maxFileBytes ?? RUN_LIMITS.maxScreenshotBytes;
    this.budgetBytes = options.budgetBytes ?? RUN_LIMITS.evidenceBudgetBytes;
    this.retentionDays = options.retentionDays ?? RUN_LIMITS.evidenceRetentionDays;
    this.identifierFactory = options.identifierFactory ?? (() => `evi_${randomBytes(16).toString("hex")}.png`);
    this.clock = options.clock ?? (() => new Date());
    if (!Number.isSafeInteger(this.maxFileBytes) || this.maxFileBytes < 1) throw new Error("Evidence max file size must be a positive integer.");
    if (!Number.isSafeInteger(this.budgetBytes) || this.budgetBytes < this.maxFileBytes) throw new Error("Evidence budget must be at least the max file size.");
    if (!Number.isSafeInteger(this.retentionDays) || this.retentionDays < 1) throw new Error("Evidence retention must be a positive number of days.");
  }

  async initialize(): Promise<void> {
    this.initialization ??= this.initializeDirectory();
    return this.initialization;
  }

  private async initializeDirectory(): Promise<void> {
    try {
      await mkdir(this.configuredDirectory, { recursive: true, mode: 0o700 });
      const directoryStat = await lstat(this.configuredDirectory);
      if (directoryStat.isSymbolicLink() || !directoryStat.isDirectory()) {
        throw new EvidenceStorageError("STORAGE_FAILURE", "Evidence directory must be a real directory, not a symlink or file.");
      }
      this.rootDirectory = await realpath(this.configuredDirectory);
    } catch (error) {
      throw asStorageError(error, "Evidence directory could not be initialized.");
    }
  }

  async store(input: StoreEvidenceInput): Promise<EvidenceMetadata> {
    let evidenceType: EvidenceType;
    try {
      evidenceType = parseEvidenceType(input.evidenceType);
    } catch (error) {
      throw new EvidenceStorageError("INVALID_TYPE", "Evidence type is not allowed.", { cause: error });
    }
    const expectedContentType = EVIDENCE_CONTENT_TYPES[evidenceType];
    if (input.contentType !== expectedContentType) {
      throw new EvidenceStorageError("INVALID_CONTENT_TYPE", "Content type does not match the allowed evidence type.");
    }
    const data = Buffer.from(input.data);
    if (data.byteLength === 0 || !data.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) {
      throw new EvidenceStorageError("INVALID_DATA", "Screenshot evidence must contain a PNG file.");
    }
    if (data.byteLength > this.maxFileBytes) {
      throw new EvidenceStorageError("TOO_LARGE", `Evidence exceeds the ${this.maxFileBytes}-byte file limit.`);
    }

    await this.initialize();
    return this.exclusive(async () => {
      try {
        const existingBytes = await this.countStoredBytes();
        if (existingBytes + data.byteLength > this.budgetBytes) {
          throw new EvidenceStorageError("STORAGE_BUDGET_EXCEEDED", "Evidence storage budget would be exceeded.");
        }

        const storageIdentifier = this.identifierFactory();
        if (!isValidStorageIdentifier(storageIdentifier)) {
          throw new EvidenceStorageError("STORAGE_FAILURE", "Evidence identifier generator returned an invalid identifier.");
        }
        const temporaryName = `.${storageIdentifier}.${randomUUID().replaceAll("-", "")}.tmp`;
        const temporaryPath = join(this.rootDirectory, temporaryName);
        const finalPath = this.pathForIdentifier(storageIdentifier);
        let handle: Awaited<ReturnType<typeof open>> | undefined;

        try {
          handle = await open(temporaryPath, constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY, 0o600);
          await handle.writeFile(data);
          await handle.sync();
          await handle.close();
          handle = undefined;

          // link() publishes the complete same-directory file atomically and fails if the key already exists.
          await link(temporaryPath, finalPath);
          await unlink(temporaryPath);
        } catch (error) {
          if (handle) await handle.close().catch(() => undefined);
          await unlink(temporaryPath).catch(() => undefined);
          if (error && typeof error === "object" && "code" in error && error.code === "EEXIST") {
            throw new EvidenceStorageError("IDENTIFIER_COLLISION", "Evidence identifier already exists; existing evidence was preserved.", { cause: error });
          }
          throw error;
        }

        const createdAt = this.clock();
        return {
          storageIdentifier,
          evidenceType,
          contentType: expectedContentType,
          byteSize: data.byteLength,
          createdAt,
          expiresAt: new Date(createdAt.getTime() + this.retentionDays * 24 * 60 * 60 * 1_000),
        };
      } catch (error) {
        throw asStorageError(error, "Evidence could not be stored.");
      }
    });
  }

  async getMetadata(storageIdentifier: string): Promise<EvidenceMetadata | null> {
    await this.initialize();
    const filePath = await this.safeFilePath(storageIdentifier);
    if (!filePath) return null;
    try {
      const fileStat = await lstat(filePath);
      const createdAt = new Date(fileStat.birthtimeMs > 0 ? fileStat.birthtimeMs : fileStat.ctimeMs);
      return {
        storageIdentifier,
        evidenceType: "screenshot",
        contentType: "image/png",
        byteSize: fileStat.size,
        createdAt,
        expiresAt: new Date(createdAt.getTime() + this.retentionDays * 24 * 60 * 60 * 1_000),
      };
    } catch (error) {
      throw asStorageError(error, "Evidence metadata could not be read.");
    }
  }

  async read(storageIdentifier: string): Promise<Buffer | null> {
    await this.initialize();
    const filePath = await this.safeFilePath(storageIdentifier);
    if (!filePath) return null;
    try {
      const fileHandle = await open(filePath, constants.O_RDONLY);
      try {
        const fileStat = await fileHandle.stat();
        if (!fileStat.isFile() || fileStat.size > this.maxFileBytes) {
          throw new EvidenceStorageError("STORAGE_FAILURE", "Evidence file is not a valid regular file.");
        }
        const data = await fileHandle.readFile();
        if (data.byteLength > this.maxFileBytes || !data.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) {
          throw new EvidenceStorageError("STORAGE_FAILURE", "Evidence file content is invalid.");
        }
        return data;
      } finally {
        await fileHandle.close();
      }
    } catch (error) {
      if (error instanceof EvidenceStorageError) throw error;
      if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return null;
      throw asStorageError(error, "Evidence could not be read.");
    }
  }

  async remove(storageIdentifier: string): Promise<boolean> {
    await this.initialize();
    return this.exclusive(async () => {
      const filePath = await this.safeFilePath(storageIdentifier);
      if (!filePath) return false;
      try {
        await unlink(filePath);
        return true;
      } catch (error) {
        if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return false;
        throw asStorageError(error, "Evidence could not be removed.");
      }
    });
  }

  async cleanup(
    validStorageIdentifiers: ReadonlySet<string>,
    options: { now?: Date; orphanGraceMs?: number; temporaryGraceMs?: number } = {},
  ): Promise<EvidenceCleanupResult> {
    await this.initialize();
    for (const storageIdentifier of validStorageIdentifiers) {
      if (!isValidStorageIdentifier(storageIdentifier)) {
        throw new EvidenceStorageError("INVALID_IDENTIFIER", "Cleanup received an invalid evidence identifier.");
      }
    }
    return this.exclusive(async () => {
      const now = options.now?.getTime() ?? this.clock().getTime();
      const orphanGraceMs = options.orphanGraceMs ?? DEFAULT_ORPHAN_GRACE_MS;
      const temporaryGraceMs = options.temporaryGraceMs ?? DEFAULT_TEMPORARY_GRACE_MS;
      const result: EvidenceCleanupResult = { temporaryFilesRemoved: 0, orphanFilesRemoved: 0, bytesRemoved: 0 };
      let entries;
      try {
        entries = await readdir(this.rootDirectory, { withFileTypes: true });
      } catch (error) {
        throw asStorageError(error, "Evidence directory could not be scanned for cleanup.");
      }

      for (const entry of entries) {
        if (entry.isSymbolicLink() || !entry.isFile()) continue;
        const isTemporary = TEMPORARY_FILE_PATTERN.test(entry.name);
        const isEvidenceFile = STORAGE_IDENTIFIER_PATTERN.test(entry.name);
        if (!isTemporary && !isEvidenceFile) continue;
        if (isEvidenceFile && validStorageIdentifiers.has(entry.name)) continue;

        const path = join(this.rootDirectory, entry.name);
        try {
          const fileStat = await lstat(path);
          if (!fileStat.isFile() || fileStat.isSymbolicLink()) continue;
          const graceMs = isTemporary ? temporaryGraceMs : orphanGraceMs;
          if (now - fileStat.mtimeMs < graceMs) continue;
          await unlink(path);
          result.bytesRemoved += fileStat.size;
          if (isTemporary) result.temporaryFilesRemoved += 1;
          else result.orphanFilesRemoved += 1;
        } catch (error) {
          if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") continue;
          throw asStorageError(error, "Evidence cleanup failed.");
        }
      }
      return result;
    });
  }

  private async safeFilePath(storageIdentifier: string): Promise<string | null> {
    if (!isValidStorageIdentifier(storageIdentifier)) {
      throw new EvidenceStorageError("INVALID_IDENTIFIER", "Evidence identifier is invalid.");
    }
    const filePath = this.pathForIdentifier(storageIdentifier);
    try {
      const fileStat = await lstat(filePath);
      if (fileStat.isSymbolicLink() || !fileStat.isFile()) {
        throw new EvidenceStorageError("STORAGE_FAILURE", "Evidence path is not a regular file.");
      }
      const resolvedFilePath = await realpath(filePath);
      const relativePath = relative(this.rootDirectory, resolvedFilePath);
      if (relativePath !== storageIdentifier || isAbsolute(relativePath) || relativePath.startsWith(`..${sep}`)) {
        throw new EvidenceStorageError("STORAGE_FAILURE", "Evidence path resolves outside its configured directory.");
      }
      return resolvedFilePath;
    } catch (error) {
      if (error instanceof EvidenceStorageError) throw error;
      if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return null;
      throw asStorageError(error, "Evidence path could not be validated.");
    }
  }

  private pathForIdentifier(storageIdentifier: string): string {
    if (!isValidStorageIdentifier(storageIdentifier)) {
      throw new EvidenceStorageError("INVALID_IDENTIFIER", "Evidence identifier is invalid.");
    }
    const filePath = resolve(this.rootDirectory, storageIdentifier);
    if (dirname(filePath) !== this.rootDirectory || basename(filePath) !== storageIdentifier) {
      throw new EvidenceStorageError("INVALID_IDENTIFIER", "Evidence identifier is invalid.");
    }
    return filePath;
  }

  private async countStoredBytes(): Promise<number> {
    let total = 0;
    for (const entry of await readdir(this.rootDirectory, { withFileTypes: true })) {
      if (!entry.isFile() || !STORAGE_IDENTIFIER_PATTERN.test(entry.name)) continue;
      const fileStat = await lstat(join(this.rootDirectory, entry.name));
      if (fileStat.isFile() && !fileStat.isSymbolicLink()) total += fileStat.size;
    }
    return total;
  }

  private async exclusive<T>(operation: () => Promise<T>): Promise<T> {
    const key = this.rootDirectory;
    const previous = directoryOperationTails.get(key) ?? Promise.resolve();
    let release!: () => void;
    const gate = new Promise<void>((resolveGate) => { release = resolveGate; });
    const tail = previous.then(() => gate);
    directoryOperationTails.set(key, tail);
    await previous;
    try {
      return await operation();
    } finally {
      release();
      void tail.then(() => {
        if (directoryOperationTails.get(key) === tail) directoryOperationTails.delete(key);
      });
    }
  }
}
