import { DEFAULT_LIMITS, type Limits } from "./plan-order";

/** Personal settings tighten the product caps. They never raise them. */
export function parseLimits(value: unknown): Limits {
  if (!value || typeof value !== "object") throw new Error("Limits are required.");
  const v = value as Record<string, unknown>;
  const ranges: Record<keyof Limits, [number, number]> = { maxTotalNotionalUsdc: [1, DEFAULT_LIMITS.maxTotalNotionalUsdc], maxLeverage: [1, DEFAULT_LIMITS.maxLeverage], openSlippage: [0.001, DEFAULT_LIMITS.openSlippage], closeSlippage: [0.001, DEFAULT_LIMITS.closeSlippage] };
  for (const key of Object.keys(ranges) as (keyof Limits)[]) {
    const n = v[key], [min, max] = ranges[key];
    if (typeof n !== "number" || !Number.isFinite(n) || n < min || n > max) throw new Error(`Invalid ${key}. Allowed range: ${min} to ${max}.`);
  }
  return { maxTotalNotionalUsdc: v.maxTotalNotionalUsdc as number, maxLeverage: v.maxLeverage as number, openSlippage: v.openSlippage as number, closeSlippage: v.closeSlippage as number };
}

export function parseExpiry(value: unknown, now: Date): Date | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string") throw new Error("Invalid rule expiry.");
  const expiry = new Date(value);
  if (!Number.isFinite(expiry.getTime()) || expiry.getTime() <= now.getTime() || expiry.getTime() > now.getTime() + 90 * 86400_000) throw new Error("Choose a future expiry within 90 days.");
  return expiry;
}

export class RuleExpiredError extends Error {
  constructor() { super("The rule expired before order submission."); this.name = "RuleExpiredError"; }
}
