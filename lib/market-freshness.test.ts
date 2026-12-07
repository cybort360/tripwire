import { describe, expect, it } from "vitest";
import { currentChoice, snapshotIsOpen, timeIsFresh } from "./market-freshness";
const now = Date.parse("2026-12-07T10:00:00Z");
const fresh = { checkedAt: new Date(now).toISOString(), closesAt: new Date(now + 10000).toISOString() };
describe("market freshness", () => {
  it("requires recent checks and rejects expired or future-dated checks", () => {
    expect(currentChoice(fresh, now)).toBe(true);
    expect(currentChoice(fresh, now + 10000)).toBe(false);
    expect(timeIsFresh(new Date(now - 60000), now)).toBe(false);
    expect(timeIsFresh(new Date(now + 60000), now)).toBe(false);
    expect(timeIsFresh(undefined, now)).toBe(false);
  });
  it("never treats an open flag as proof when a result or deadline says otherwise", () => {
    const snapshot = { ...fresh, status: "open", result: null, fetchedAt: fresh.checkedAt };
    expect(snapshotIsOpen(snapshot, now)).toBe(true);
    expect(snapshotIsOpen({ ...snapshot, result: "yes" }, now)).toBe(false);
    expect(snapshotIsOpen({ ...snapshot, closesAt: null }, now)).toBe(false);
    expect(snapshotIsOpen(snapshot, now + 10000)).toBe(false);
  });
});
