import { describe, expect, it } from "vitest";
import { DEFAULT_LIMITS, planOrder, type OrderContext } from "./plan-order";

const ctx = (over: Partial<OrderContext> = {}): OrderContext => ({
  markPrice: 200,
  positionBase: 0,
  collateralUsdc: 100,
  openNotionalUsdc: 0,
  baseStep: 0.01,
  limits: DEFAULT_LIMITS,
  ...over,
});

describe("planOrder", () => {
  it("uses $50 total and 3x leverage as defaults", () => {
    expect(DEFAULT_LIMITS).toMatchObject({ maxTotalNotionalUsdc: 50, maxLeverage: 3 });
  });

  it("sizes an open long from USDC notional", () => {
    expect(planOrder({ kind: "open_long", notionalUsdc: 10 }, ctx())).toEqual({
      side: "buy",
      baseUnits: 0.05,
      reduceOnly: false,
      priceLimitUsd: 202,
    });
  });

  it("sells for an open short", () => {
    expect(planOrder({ kind: "open_short", notionalUsdc: 10 }, ctx())).toMatchObject({ side: "sell", baseUnits: 0.05 });
  });

  it("rounds down to the lot step", () => {
    // $10 / 300 = 0.0333.. → 0.03
    expect(planOrder({ kind: "open_long", notionalUsdc: 10 }, ctx({ markPrice: 300 }))).toMatchObject({ baseUnits: 0.03 });
  });

  it("rejects an order that rounds to zero", () => {
    expect(planOrder({ kind: "open_long", notionalUsdc: 1 }, ctx({ markPrice: 200, baseStep: 0.01 }))).toEqual({
      error: "order below minimum size",
    });
  });

  it("rejects going over the total notional limit", () => {
    expect(planOrder({ kind: "open_long", notionalUsdc: 10 }, ctx({ openNotionalUsdc: 45 }))).toEqual({
      error: "exceeds $50 limit",
    });
  });

  it("rejects going over max leverage", () => {
    const limits = { ...DEFAULT_LIMITS, maxTotalNotionalUsdc: 1000, maxLeverage: 3 };
    expect(planOrder({ kind: "open_long", notionalUsdc: 100 }, ctx({ collateralUsdc: 20, limits }))).toEqual({
      error: "exceeds 3x leverage",
    });
  });

  it("closes a long with a reduce-only sell of the whole position", () => {
    expect(planOrder({ kind: "close" }, ctx({ positionBase: 0.3 }))).toMatchObject({ side: "sell", baseUnits: 0.3, reduceOnly: true });
  });

  it("closes a short with a reduce-only buy", () => {
    expect(planOrder({ kind: "close" }, ctx({ positionBase: -0.3 }))).toMatchObject({ side: "buy", baseUnits: 0.3, reduceOnly: true });
  });

  it("reduces by a percent, rounded down to the step", () => {
    expect(planOrder({ kind: "reduce", pct: 50 }, ctx({ positionBase: 0.3 }))).toMatchObject({ side: "sell", baseUnits: 0.15, reduceOnly: true });
  });

  it("refuses close or reduce with no open position", () => {
    expect(planOrder({ kind: "close" }, ctx({ positionBase: 0 }))).toEqual({ error: "no open position" });
    expect(planOrder({ kind: "reduce", pct: 50 }, ctx({ positionBase: 0 }))).toEqual({ error: "no open position" });
  });

  it("does not apply the open limits to closing orders", () => {
    expect(planOrder({ kind: "close" }, ctx({ positionBase: 1, openNotionalUsdc: 500 }))).toMatchObject({ baseUnits: 1 });
  });

  describe("price limit", () => {
    it("caps opening slippage at 1% by default", () => {
      expect(DEFAULT_LIMITS).toMatchObject({ openSlippage: 0.01, closeSlippage: 0.03 });
    });

    it("buys no higher than 1% above mark on an open long", () => {
      expect(planOrder({ kind: "open_long", notionalUsdc: 10 }, ctx())).toMatchObject({ priceLimitUsd: 202 });
    });

    it("sells no lower than 1% below mark on an open short", () => {
      expect(planOrder({ kind: "open_short", notionalUsdc: 10 }, ctx())).toMatchObject({ priceLimitUsd: 198 });
    });

    it("gives closing orders a wider 3% cap, because getting out matters more than the price", () => {
      expect(planOrder({ kind: "close" }, ctx({ positionBase: 0.5 }))).toMatchObject({ side: "sell", priceLimitUsd: 194 });
      expect(planOrder({ kind: "reduce", pct: 50 }, ctx({ positionBase: -0.5 }))).toMatchObject({ side: "buy", priceLimitUsd: 206 });
    });

    it("rounds away float noise in the limit", () => {
      // 97123.45 * 1.01 = 98094.6845 (and float error past the 6th decimal)
      expect(planOrder({ kind: "open_long", notionalUsdc: 10 }, ctx({ markPrice: 97123.45, baseStep: 0.00001 }))).toMatchObject({ priceLimitUsd: 98094.6845 });
    });
  });
});
