import { RuleExpiredError } from "./limits";
import type { Submission } from "./submission";
import { evaluateTrigger, oddsCrossed } from "./evaluate";
import type { fetchMarkets } from "./jupiter";
import type { Phoenix } from "./phoenix";
import { phoenixQuote, type Quote } from "./practice";
import { DEFAULT_LIMITS, planOrder, type Limits } from "./plan-order";
import type { Repo } from "./db/rules";
import type { MarketSnapshot, Rule } from "./types";

export interface TickDeps {
  repo: Pick<Repo, "listArmed" | "claimRule" | "finishRule" | "pauseAllForWallet" | "setOddsMetSince">;
  limits?: (wallet: string) => Promise<Limits>;
  expireRule?: (id: string) => Promise<boolean>;
  pauseLive?: (wallet: string) => Promise<void>;
  recordSubmission?: (ruleId: string, snapshot: MarketSnapshot, submission: Submission) => Promise<void>;
  hasUnresolvedLive?: (wallet: string) => Promise<boolean>;
  liveEnabled?: boolean;
  canContinue?: () => boolean;
  practice?: (rule: Rule, snapshot: MarketSnapshot, quote: (symbol: string) => Promise<Quote>) => Promise<void>;
  quote?: (symbol: string) => Promise<Quote>;
  phoenix: Phoenix;
  fetchMarkets: (ids: string[]) => ReturnType<typeof fetchMarkets>;
  now: () => Date;
  log: (m: string) => void;
}

type Outcome = "fired" | "failed" | "expired" | "none";

/** Odds must stay past the line this long before a rule fires, so a one-off spike on a thin market can't trade you. */
export const ODDS_HOLD_MS = 30_000;

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

async function processRule(d: TickDeps, r: Rule, m: MarketSnapshot | undefined, delegated: Map<string, Promise<boolean>>): Promise<Outcome> {
  const now = d.now();
  if (r.expiresAt && new Date(r.expiresAt).getTime() <= now.getTime()) {
    return await d.expireRule?.(r.id) ? "expired" : "none";
  }
  const crossed = oddsCrossed(r.trigger, m, now);
  if ((r.trigger.kind === "odds_above" || r.trigger.kind === "odds_below") && crossed !== true && r.oddsMetSince) await d.repo.setOddsMetSince(r.id, null);

  const verdict = evaluateTrigger(r.trigger, m, now);
  if (verdict === "wait" || !m) return "none";

  if (verdict === "fire" && crossed === true) {
    if (!r.oddsMetSince) {
      await d.repo.setOddsMetSince(r.id, now);
      return "none";
    }
    if (now.getTime() - r.oddsMetSince.getTime() < ODDS_HOLD_MS) return "none";
  }

  if (verdict === "expire") {
    if (!(await d.repo.claimRule(r.id))) return "none";
    await d.repo.finishRule(r.id, "expired", { snapshot: m });
    return "expired";
  }

  if (r.mode === "alert") {
    if (!(await d.repo.claimRule(r.id))) return "none";
    await d.repo.finishRule(r.id, "fired", { snapshot: m, details: { mode: "alert" } });
    return "fired";
  }

  if (r.mode === "practice") {
    if (!d.practice) return "none";
    if (!(await d.repo.claimRule(r.id))) return "none";
    try {
      await d.practice(r, m, async symbol => {
        const quote = await (d.quote ?? phoenixQuote)(symbol);
        if (evaluateTrigger(r.trigger, m, d.now()) !== "fire") throw new Error("Market signal expired during preparation. No simulated order was placed.");
        return quote;
      });
      return "fired";
    } catch (e) {
      if (e instanceof RuleExpiredError) {
        await d.repo.finishRule(r.id, "expired", { snapshot: m });
        return "expired";
      }
      await d.repo.finishRule(r.id, "failed", { snapshot: m, error: message(e) });
      return "failed";
    }
  }

  if (d.liveEnabled === false || d.canContinue?.() === false) return "none";

  // verdict === "fire": never act for a user who took the bot's permission away.
  if (!delegated.has(r.ownerWallet)) delegated.set(r.ownerWallet, d.phoenix.isDelegatedToBot(r.ownerWallet));
  if (!(await delegated.get(r.ownerWallet))) {
    await (d.pauseLive ? d.pauseLive(r.ownerWallet) : d.repo.pauseAllForWallet(r.ownerWallet));
    d.log(`paused rules for ${r.ownerWallet}: bot is no longer delegated`);
    return "none";
  }

  if (await d.hasUnresolvedLive?.(r.ownerWallet)) return "none";
  if (!(await d.repo.claimRule(r.id))) return "none";
  let prepared: Submission | undefined;
  try {
    const ctx = await d.phoenix.orderContext(r.ownerWallet, r.symbol);
    if (r.expiresAt && new Date(r.expiresAt).getTime() <= d.now().getTime()) throw new RuleExpiredError();
    if (evaluateTrigger(r.trigger, m, d.now()) !== "fire") throw new Error("Market signal is no longer fresh. No order was submitted.");
    const plan = planOrder(r.action, { ...ctx, limits: d.limits ? await d.limits(r.ownerWallet) : DEFAULT_LIMITS });
    if ("error" in plan) {
      await d.repo.finishRule(r.id, "failed", { snapshot: m, error: plan.error });
      return "failed";
    }
    if (d.canContinue?.() === false) throw new Error("Monitoring lease lost before submission.");
    const persist = d.recordSubmission ? async (submission: Submission) => {
      if (r.expiresAt && new Date(r.expiresAt).getTime() <= d.now().getTime()) throw new RuleExpiredError();
      if (evaluateTrigger(r.trigger, m, d.now()) !== "fire") throw new Error("Market signal is no longer fresh. No order was submitted.");
      prepared = submission;
      await d.recordSubmission!(r.id, m, submission);
      if (d.canContinue?.() === false) throw new Error("Monitoring lease lost before broadcast.");
    } : undefined;
    const txSignature = persist ? await d.phoenix.placeOrder(r.ownerWallet, r.symbol, plan, persist) : await d.phoenix.placeOrder(r.ownerWallet, r.symbol, plan);
    await d.repo.finishRule(r.id, "fired", { snapshot: m, txSignature });
    d.log(`fired ${r.id}: ${txSignature}`);
    return "fired";
  } catch (e) {
    if (e instanceof RuleExpiredError && !prepared) {
      await d.repo.finishRule(r.id, "expired", { snapshot: m });
      return "expired";
    }
    if (prepared) {
      await d.repo.finishRule(r.id, "unconfirmed", { snapshot: m, txSignature: prepared.signature, error: "Submission awaiting reconciliation. No automatic retry will occur." });
      return "none";
    }
    await d.repo.finishRule(r.id, "failed", { snapshot: m, error: message(e) });
    return "failed";
  }
}

/** One pass over all armed rules. Never throws for a single rule's failure. */
export async function runTick(d: TickDeps): Promise<{ fired: number; failed: number; expired: number }> {
  const armed = await d.repo.listArmed();
  const counts = { fired: 0, failed: 0, expired: 0 };
  if (armed.length === 0) return counts;

  const markets = await d.fetchMarkets([...new Set(armed.filter(r => !r.expiresAt || new Date(r.expiresAt).getTime() > d.now().getTime()).map((r) => r.marketId))]);
  const delegated = new Map<string, Promise<boolean>>();

  for (const r of armed) {
    try {
      if (d.canContinue?.() === false) break;
      const outcome = await processRule(d, r, markets.get(r.marketId), delegated);
      if (outcome !== "none") counts[outcome]++;
    } catch (e) {
      d.log(`rule ${r.id} skipped this tick: ${message(e)}`);
    }
  }
  return counts;
}
