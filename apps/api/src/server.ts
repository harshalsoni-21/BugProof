import "dotenv/config";
import { buildApp } from "./app.js";
import { loadConfig } from "./config.js";
import { prisma } from "./db.js";
import { registerGracefulShutdown } from "./lifecycle.js";
import { PrismaProjectRepository } from "./projects/prisma-repository.js";

async function start(): Promise<void> {
  const config = loadConfig();
  const app = buildApp(new PrismaProjectRepository(prisma));
  const shutdown = registerGracefulShutdown(app, () => prisma.$disconnect());

  try {
    await app.listen(config);
  } catch (error) {
    app.log.error({ err: error }, "API startup failed");
    process.exitCode = 1;
    await shutdown();
  }
}

void start();
