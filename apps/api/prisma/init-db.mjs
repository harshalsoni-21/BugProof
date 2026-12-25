import { closeSync, mkdirSync, openSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const connectionString = process.env.DATABASE_URL ?? "file:./dev.db";
if (!connectionString.startsWith("file:")) {
  throw new Error("Local database initialization accepts only a SQLite file: DATABASE_URL.");
}

const schemaUrl = pathToFileURL(resolve("prisma/schema.prisma"));
const databaseUrl = new URL(connectionString.slice("file:".length), schemaUrl);
if (databaseUrl.protocol !== "file:") throw new Error("DATABASE_URL must identify a local SQLite file.");
const databasePath = fileURLToPath(databaseUrl);
mkdirSync(dirname(databasePath), { recursive: true });
try {
  closeSync(openSync(databasePath, "wx"));
  console.log(`Created empty SQLite database at ${databasePath}`);
} catch (error) {
  if (error && typeof error === "object" && "code" in error && error.code === "EEXIST") {
    console.log("SQLite database already exists; preserving its contents.");
  } else {
    throw error;
  }
}
