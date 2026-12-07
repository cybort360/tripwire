import { describe, expect, it } from "vitest";
import { toNumber } from "./phoenix";

describe("toNumber (Phoenix price shapes)", () => {
  it("reads the live mark-price shape { price, slot }", () => {
    expect(toNumber({ price: 60.91, slot: 477532040 })).toBe(60.91);
  });

  it("reads plain numbers, decimal strings and { value }", () => {
    expect(toNumber(60.91)).toBe(60.91);
    expect(toNumber("60.91")).toBe(60.91);
    expect(toNumber({ value: "60.91" })).toBe(60.91);
  });

  it("throws on null or garbage instead of returning NaN", () => {
    expect(() => toNumber(null)).toThrow();
    expect(() => toNumber({ foo: 1 })).toThrow();
  });
});

describe("marketOrderParams", () => {
  it("marks closing orders reduce-only so they can never flip a position", async () => {
    const { marketOrderParams } = await import("./phoenix");
    const { OrderFlags, Side } = await import("@ellipsis-labs/rise");
    expect(marketOrderParams("SOL", { side: "sell", baseUnits: 0.3, reduceOnly: true, priceLimitUsd: 194 })).toEqual({
      symbol: "SOL",
      side: Side.Ask,
      baseUnits: "0.3",
      priceLimitUsd: "194",
      orderFlags: OrderFlags.ReduceOnly,
    });
  });

  it("sends no flags on opening orders", async () => {
    const { marketOrderParams } = await import("./phoenix");
    const { OrderFlags, Side } = await import("@ellipsis-labs/rise");
    expect(marketOrderParams("SOL", { side: "buy", baseUnits: 0.05, reduceOnly: false, priceLimitUsd: 202 })).toEqual({
      symbol: "SOL",
      side: Side.Bid,
      baseUnits: "0.05",
      priceLimitUsd: "202",
      orderFlags: OrderFlags.None,
    });
  });
});
