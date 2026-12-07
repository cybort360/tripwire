import { describe, expect, it } from "vitest";
import { parseAction, parseTrigger } from "./types";

describe("parseTrigger", () => {
  it("accepts a valid odds trigger", () => {
    expect(parseTrigger({ kind: "odds_above", pct: 60 })).toEqual({ kind: "odds_above", pct: 60 });
  });

  it("accepts resolution triggers", () => {
    expect(parseTrigger({ kind: "resolves_yes" })).toEqual({ kind: "resolves_yes" });
    expect(parseTrigger({ kind: "resolves_no" })).toEqual({ kind: "resolves_no" });
  });

  it.each([0, 100, 12.5, Number.NaN])("rejects odds pct %s", (pct) => {
    expect(() => parseTrigger({ kind: "odds_above", pct })).toThrow();
  });

  it("rejects an unknown kind", () => {
    expect(() => parseTrigger({ kind: "moon" })).toThrow();
    expect(() => parseTrigger(null)).toThrow();
  });
});

describe("parseAction", () => {
  it("accepts open, close and reduce", () => {
    expect(parseAction({ kind: "open_long", notionalUsdc: 10 })).toEqual({ kind: "open_long", notionalUsdc: 10 });
    expect(parseAction({ kind: "close" })).toEqual({ kind: "close" });
    expect(parseAction({ kind: "reduce", pct: 50 })).toEqual({ kind: "reduce", pct: 50 });
  });

  it("rejects a zero or negative notional", () => {
    expect(() => parseAction({ kind: "open_long", notionalUsdc: 0 })).toThrow();
    expect(() => parseAction({ kind: "open_short", notionalUsdc: -5 })).toThrow();
  });

  it("rejects reduce outside 1..100", () => {
    expect(() => parseAction({ kind: "reduce", pct: 150 })).toThrow();
    expect(() => parseAction({ kind: "reduce", pct: 0 })).toThrow();
  });

  it("rejects an unknown kind", () => {
    expect(() => parseAction({ kind: "yolo" })).toThrow();
  });
});
