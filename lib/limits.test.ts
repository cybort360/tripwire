import { describe, expect, it } from "vitest";
import { parseExpiry, parseLimits } from "./limits";
import { DEFAULT_LIMITS } from "./plan-order";
describe("personal limits", () => {
  it("accepts tighter limits and rejects values above product caps", () => {
    expect(parseLimits({ ...DEFAULT_LIMITS, maxTotalNotionalUsdc: 20, maxLeverage: 2 })).toMatchObject({ maxTotalNotionalUsdc: 20, maxLeverage: 2 });
    for (const invalid of [{ maxTotalNotionalUsdc: 51 }, { maxLeverage: 4 }, { openSlippage: 0.02 }, { closeSlippage: 0.04 }, { maxLeverage: NaN }, { maxTotalNotionalUsdc: "10" }]) {
      expect(() => parseLimits({ ...DEFAULT_LIMITS, ...invalid })).toThrow();
    }
  });
  it("accepts no expiry or a future date and rejects past or invalid values", () => {
    const now = new Date("2026-12-07T10:00:00Z");
    expect(parseExpiry(null, now)).toBeNull();
    expect(parseExpiry("2026-12-08T10:00:00Z", now)?.toISOString()).toBe("2026-12-08T10:00:00.000Z");
    for (const invalid of ["bad", "2026-12-06", "2028-01-01", 123]) expect(() => parseExpiry(invalid, now)).toThrow();
  });
});
