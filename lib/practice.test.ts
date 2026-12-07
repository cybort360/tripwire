import { describe, expect, it, vi } from "vitest";
import { applyPracticeFill, newPracticeAccount, practiceContext, simulateOrder } from "./practice";
import { DEFAULT_LIMITS } from "./plan-order";
import { runTick, type TickDeps } from "./tick";
import type { MarketSnapshot, Rule } from "./types";

const quotes = { SOL: { price: 200, baseStep: 0.001 } };
describe("practice trading", () => {
  it("opens, marks, and closes a virtual position with realized P&L", () => {
    const opened = simulateOrder(newPracticeAccount(), "SOL", { kind: "open_long", notionalUsdc: 40 }, quotes, DEFAULT_LIMITS);
    expect(opened.account.balance).toBe(1000);
    expect(opened.account.positions.SOL.base).toBe(0.2);
    const higher = { SOL: { price: 220, baseStep: 0.001 } };
    expect(practiceContext(opened.account, "SOL", higher).collateralUsdc).toBe(1004);
    const closed = simulateOrder(opened.account, "SOL", { kind: "close" }, higher, DEFAULT_LIMITS);
    expect(closed.account.balance).toBe(1004);
    expect(closed.account.positions).toEqual({});
  });
  it("realizes short losses and never mutates the input", () => {
    const initial = { balance: 1000, positions: { SOL: { base: -0.1, entryPrice: 200 } } };
    const closed = simulateOrder(initial, "SOL", { kind: "close" }, { SOL: { price: 220, baseStep: 0.001 } }, DEFAULT_LIMITS);
    expect(closed.account.balance).toBe(998);
    expect(initial.positions.SOL.base).toBe(-0.1);
  });
  it("rejects missing prices, excess exposure, and reducing an absent position", () => {
    expect(() => practiceContext(newPracticeAccount(), "SOL", {})).toThrow("price unavailable");
    expect(() => simulateOrder(newPracticeAccount(), "SOL", { kind: "open_long", notionalUsdc: 51 }, quotes, DEFAULT_LIMITS)).toThrow("limit");
    expect(() => simulateOrder(newPracticeAccount(), "SOL", { kind: "close" }, quotes, DEFAULT_LIMITS)).toThrow("no open position");
  });
  it("never flips a reduce-only position", () => {
    expect(() => applyPracticeFill({ balance: 1000, positions: { SOL: { base: 1, entryPrice: 200 } } }, "SOL", { side: "sell", baseUnits: 2, reduceOnly: true, priceLimitUsd: 190 }, 200)).toThrow("Reduce-only");
  });
  it("never calls live account checks or order submission for a practice rule", async () => {
    const now = new Date();
    const rule: Rule = { id: "r", ownerWallet: "w", marketId: "m", marketTitle: "Market", mode: "practice", trigger: { kind: "resolves_yes" }, action: { kind: "open_long", notionalUsdc: 10 }, symbol: "SOL", status: "armed", createdAt: now, oddsMetSince: null };
    const snap: MarketSnapshot = { marketId: "m", status: "closed", result: "yes", yesProb: 1, fetchedAt: now };
    const practice = vi.fn(async () => {});
    const live = vi.fn(async () => { throw new Error("Live path must not run"); });
    const deps: TickDeps = { repo: { listArmed: async () => [rule], claimRule: async () => true, finishRule: vi.fn(), pauseAllForWallet: vi.fn(), setOddsMetSince: vi.fn() }, phoenix: { isDelegatedToBot: live, orderContext: live, placeOrder: live }, practice, fetchMarkets: async () => new Map([["m", snap]]), now: () => now, log: () => {} };
    expect(await runTick(deps)).toMatchObject({ fired: 1 });
    expect(practice).toHaveBeenCalledOnce();
    expect(live).not.toHaveBeenCalled();
  });
});

describe("alert-only execution", () => {
  it("records one alert without checking delegation or submitting a trade", async () => {
    const now = new Date();
    const r: Rule = { id: "a", ownerWallet: "w", marketId: "m", marketTitle: "Market", mode: "alert", trigger: { kind: "resolves_yes" }, action: { kind: "notify" }, symbol: "SOL", status: "armed", createdAt: now, oddsMetSince: null };
    const snapshot: MarketSnapshot = { marketId: "m", status: "closed", result: "yes", yesProb: 1, fetchedAt: now };
    let claimed = false;
    const finishRule = vi.fn();
    const live = vi.fn(async () => { throw new Error("Unexpected live call"); });
    const d: TickDeps = { repo: { listArmed: async () => [r], claimRule: async () => { if (claimed) return false; claimed = true; return true; }, finishRule, setOddsMetSince: vi.fn(), pauseAllForWallet: vi.fn() }, phoenix: { isDelegatedToBot: live, orderContext: live, placeOrder: live }, fetchMarkets: async () => new Map([["m", snapshot]]), now: () => now, log: () => {} };
    await runTick(d); await runTick(d);
    expect(finishRule).toHaveBeenCalledExactlyOnceWith("a", "fired", { snapshot, details: { mode: "alert" } });
    expect(live).not.toHaveBeenCalled();
  });
});
