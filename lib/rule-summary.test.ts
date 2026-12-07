import { describe, expect, it } from "vitest";
import { ruleSummary } from "./rule-summary";
describe("rule preview", () => {
  it("includes the exact odds hold and simulation label", () => {
    expect(ruleSummary("Fed decision", { kind: "odds_above", pct: 65 }, { kind: "open_long", notionalUsdc: 10 }, "SOL", "practice")).toBe("When Fed decision YES odds exceed 65% for 30 seconds, simulate: open a $10 long on SOL. Executes once.");
  });
  it("describes an alert without an order", () => {
    expect(ruleSummary("Fed decision", { kind: "resolves_no" }, { kind: "notify" }, "SOL", "alert")).toBe("When Fed decision resolves NO, send an in-app alert. Executes once.");
  });
});
