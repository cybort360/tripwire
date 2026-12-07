import { describe, expect, it } from "vitest";
import { pickFeatured } from "./featured";
import type { EventSummary } from "./jupiter";

const ev = (eventId: string, markets: [string, number | null, string?][]): EventSummary => ({
  eventId,
  title: `Event ${eventId}`,
  markets: markets.map(([marketId, yesProb, status = "open"]) => ({ marketId, title: `M ${marketId}`, yesProb, status })),
});

describe("pickFeatured", () => {
  it("takes the most uncertain open market from each event", () => {
    const out = pickFeatured([ev("A", [["a1", 0.9], ["a2", 0.45], ["a3", 0.3]])], 5);
    expect(out).toEqual([{ marketId: "a2", title: "Event A: M a2", yesProb: 0.45 }]);
  });

  it("skips closed markets, markets without odds, and near-certain ones", () => {
    const out = pickFeatured([ev("A", [["a1", 0.5, "closed"], ["a2", null], ["a3", 0.99], ["a4", 0.02]])], 5);
    expect(out).toEqual([]);
  });

  it("drops duplicate events across searches and caps the count", () => {
    const a = ev("A", [["a1", 0.4]]);
    const out = pickFeatured([a, a, ev("B", [["b1", 0.6]]), ev("C", [["c1", 0.2]])], 2);
    expect(out.map((m) => m.marketId)).toEqual(["a1", "b1"]);
  });
});
