import { describe, expect, it } from "vitest";
import { RUN_LIMITS, RUN_STATUSES, RESULT_STATUSES, parseScenarioId, parseScenarioIds, scenarioCatalog } from "../src/runs/contracts.js";

describe("fixed scenario and run contracts", () => {
  it("contains exactly the three approved scenarios", () => {
    expect(scenarioCatalog.map(({ id }) => id)).toEqual([
      "homepage-loads",
      "missing-element",
      "slow-page-timeout",
    ]);
  });

  it("defines reusable statuses and limits", () => {
    expect(RUN_STATUSES).toEqual(["queued", "running", "completed", "failed", "timed_out"]);
    expect(RESULT_STATUSES).toEqual(["pending", "running", "passed", "failed", "timed_out", "skipped"]);
    expect(RUN_LIMITS).toMatchObject({ maxScenariosPerRun: 3, runTimeoutMs: 10_000, screenshotTimeoutMs: 1_000 });
  });

  it("accepts only known scenario IDs and a bounded unique ID list", () => {
    expect(parseScenarioId("homepage-loads")).toBe("homepage-loads");
    expect(parseScenarioIds(["homepage-loads", "missing-element"])).toEqual(["homepage-loads", "missing-element"]);
    expect(() => parseScenarioId("unknown-scenario")).toThrow();
    expect(() => parseScenarioIds(["unknown-scenario"])).toThrow();
    expect(() => parseScenarioIds([])).toThrow();
    expect(() => parseScenarioIds(["homepage-loads", "homepage-loads"])).toThrow();
    expect(() => parseScenarioIds(["homepage-loads", "missing-element", "slow-page-timeout", "homepage-loads"])).toThrow();
    expect(() => parseScenarioIds("homepage-loads")).toThrow();
  });
});
