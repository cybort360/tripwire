import { describe, expect, it } from "vitest";
import { evaluateTrigger, oddsCrossed } from "./evaluate";
import type { MarketSnapshot, Trigger } from "./types";

const now = new Date("2026-12-04T21:41:00Z");
const fresh = new Date(now.getTime() - 5_000);

const m = (over: Partial<MarketSnapshot> = {}): MarketSnapshot => ({
  marketId: "m1",
  status: "open",
  result: null,
  yesProb: 0.5,
  fetchedAt: fresh,
  ...over,
});

const yes: Trigger = { kind: "resolves_yes" };
const no: Trigger = { kind: "resolves_no" };
const above60: Trigger = { kind: "odds_above", pct: 60 };
const below40: Trigger = { kind: "odds_below", pct: 40 };

describe("evaluateTrigger", () => {
  describe("never acts on bad data", () => {
    it("waits when the market is missing", () => {
      expect(evaluateTrigger(yes, undefined, now)).toBe("wait");
    });

    it("waits when the snapshot is older than 30s", () => {
      const stale = m({ result: "yes", status: "closed", fetchedAt: new Date(now.getTime() - 31_000) });
      expect(evaluateTrigger(yes, stale, now)).toBe("wait");
    });
  });

  describe("resolution triggers", () => {
    it("fires resolves_yes when the result is yes", () => {
      expect(evaluateTrigger(yes, m({ status: "closed", result: "yes" }), now)).toBe("fire");
    });

    it("expires resolves_yes when the result is no", () => {
      expect(evaluateTrigger(yes, m({ status: "closed", result: "no" }), now)).toBe("expire");
    });

    it("fires resolves_no when the result is no", () => {
      expect(evaluateTrigger(no, m({ status: "closed", result: "no" }), now)).toBe("fire");
    });

    it("waits while the market is open or closed but not yet resolved", () => {
      expect(evaluateTrigger(yes, m({ status: "open", result: null }), now)).toBe("wait");
      expect(evaluateTrigger(yes, m({ status: "closed", result: null }), now)).toBe("wait");
    });
  });

  describe("cancelled markets", () => {
    it.each([yes, no, above60, below40])("expires %o", (t) => {
      expect(evaluateTrigger(t, m({ status: "cancelled" }), now)).toBe("expire");
    });
  });

  describe("odds triggers", () => {
    it("fires odds_above only when strictly above", () => {
      expect(evaluateTrigger(above60, m({ yesProb: 0.61 }), now)).toBe("fire");
      expect(evaluateTrigger(above60, m({ yesProb: 0.6 }), now)).toBe("wait");
    });

    it("fires odds_below only when strictly below", () => {
      expect(evaluateTrigger(below40, m({ yesProb: 0.39 }), now)).toBe("fire");
      expect(evaluateTrigger(below40, m({ yesProb: 0.4 }), now)).toBe("wait");
    });

    it("waits when the market publishes no odds", () => {
      expect(evaluateTrigger(above60, m({ yesProb: null }), now)).toBe("wait");
    });

    it("expires once trading has closed without the condition met", () => {
      expect(evaluateTrigger(above60, m({ status: "closed", yesProb: 0.5 }), now)).toBe("expire");
      expect(evaluateTrigger(above60, m({ status: "closed", result: "no", yesProb: null }), now)).toBe("expire");
    });
  });
});

describe("oddsCrossed", () => {
  it("says whether the odds are past the line right now", () => {
    expect(oddsCrossed(above60, m({ yesProb: 0.61 }), now)).toBe(true);
    expect(oddsCrossed(above60, m({ yesProb: 0.6 }), now)).toBe(false);
    expect(oddsCrossed(below40, m({ yesProb: 0.39 }), now)).toBe(true);
  });

  it("can't say when the data is missing, stale, or has no odds", () => {
    expect(oddsCrossed(above60, undefined, now)).toBeNull();
    expect(oddsCrossed(above60, m({ yesProb: 0.9, fetchedAt: new Date(now.getTime() - 31_000) }), now)).toBeNull();
    expect(oddsCrossed(above60, m({ yesProb: null }), now)).toBeNull();
  });

  it("is null for resolution triggers, which don't hold", () => {
    expect(oddsCrossed(yes, m(), now)).toBeNull();
  });
});

it("never fires an odds trigger after the source deadline, even with an open status", () => {
  expect(evaluateTrigger(above60,m({yesProb:0.9,closesAt:new Date(now.getTime()-1).toISOString()}),now)).toBe("expire");
  expect(oddsCrossed(above60,m({yesProb:0.9,closesAt:new Date(now.getTime()-1).toISOString()}),now)).toBeNull();
});
it("does not act on invalid or future snapshot times", () => {
  for(const fetchedAt of [new Date("invalid"),new Date(now.getTime()+60000)]) expect(evaluateTrigger(above60,m({yesProb:0.9,fetchedAt}),now)).toBe("wait");
});
