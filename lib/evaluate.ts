import type { MarketSnapshot, Trigger } from "./types";

export type Verdict = "fire" | "wait" | "expire";

/**
 * Decide what a rule should do with the latest market data.
 *
 * - "fire":   the condition is met right now → place the order
 * - "wait":   not yet, or the data can't be trusted → check again next tick
 * - "expire": the condition can never be met anymore → retire the rule, no order
 *
 * The worker calls this every ~15s for every armed rule. It must be safe to
 * call repeatedly: it only reads the snapshot and never has side effects.
 */
export function evaluateTrigger(
  t: Trigger,
  m: MarketSnapshot | undefined,
  now: Date,
  maxAgeMs = 30_000,
): Verdict {
  // 1. Bad data first: nothing below may run on a missing or stale snapshot.
  if (!m || !Number.isFinite(m.fetchedAt.getTime()) || m.fetchedAt.getTime() > now.getTime() + 5000 || now.getTime() - m.fetchedAt.getTime() > maxAgeMs) return "wait";

  // 2. A cancelled market can never satisfy any trigger.
  if (m.status === "cancelled") return "expire";

  // 3. Resolution triggers: only the final result counts.
  if (t.kind === "resolves_yes" || t.kind === "resolves_no") {
    if (m.result === null) return "wait";
    const wanted = t.kind === "resolves_yes" ? "yes" : "no";
    return m.result === wanted ? "fire" : "expire";
  }

  // 4. Odds triggers: only meaningful while the market still trades.
  if (m.status !== "open" || m.result !== null || m.closesAt && new Date(m.closesAt).getTime() <= now.getTime()) return "expire";
  if (m.yesProb === null || !Number.isFinite(m.yesProb) || m.yesProb < 0 || m.yesProb > 1) return "wait";
  const threshold = t.pct / 100;
  const met = t.kind === "odds_above" ? m.yesProb > threshold : m.yesProb < threshold;
  return met ? "fire" : "wait";
}

/**
 * For odds triggers: are the odds past the line right now?
 * null when the data can't say (missing, stale, no odds) or for resolution triggers,
 * so a caller never mistakes "don't know" for "fell back".
 */
export function oddsCrossed(t: Trigger, m: MarketSnapshot | undefined, now: Date, maxAgeMs = 30_000): boolean | null {
  if (t.kind !== "odds_above" && t.kind !== "odds_below") return null;
  if (!m || !Number.isFinite(m.fetchedAt.getTime()) || m.fetchedAt.getTime() > now.getTime() + 5000 || now.getTime() - m.fetchedAt.getTime() > maxAgeMs) return null;
  if (m.status !== "open" || m.result !== null || m.closesAt && new Date(m.closesAt).getTime() <= now.getTime() || m.yesProb === null || !Number.isFinite(m.yesProb) || m.yesProb < 0 || m.yesProb > 1) return null;
  const threshold = t.pct / 100;
  return t.kind === "odds_above" ? m.yesProb > threshold : m.yesProb < threshold;
}
