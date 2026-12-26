import { FixtureServer } from "./server.js";

const fixture = new FixtureServer();
let closing = false;

async function close(signal?: NodeJS.Signals): Promise<void> {
  if (closing) return;
  closing = true;
  try {
    await fixture.close();
    if (signal === "SIGINT") process.exitCode = 130;
    if (signal === "SIGTERM") process.exitCode = 143;
  } catch (error) {
    console.error("Fixture server shutdown failed.", error);
    process.exitCode = 1;
  }
}

process.once("SIGINT", () => { void close("SIGINT"); });
process.once("SIGTERM", () => { void close("SIGTERM"); });

try {
  await fixture.start();
  console.log(`BugProof fixture listening on ${fixture.address?.address}:${fixture.address?.port}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : "Fixture server startup failed.");
  process.exitCode = 1;
}
