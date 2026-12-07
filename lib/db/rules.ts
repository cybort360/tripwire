import { and, desc, eq, lt, or, inArray, notExists, isNull } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { newPracticeAccount, simulateOrder, type Quote, type PracticeFill } from "../practice";
import type { Submission } from "../submission";
import { parseLimits, RuleExpiredError } from "../limits";
import { DEFAULT_LIMITS, type Limits } from "../plan-order";
import type { MarketSnapshot, Rule } from "../types";
import * as schema from "./schema";

const { fires, rules, usedSignatures, users, monitorHealth } = schema;

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

export interface Fire {
  id: string;
  state?: "submitted" | "confirmed" | "rejected" | "unconfirmed" | "simulated" | "alert" | "expired";
  lastValidBlockHeight?: string | null;
  ruleId: string;
  marketSnapshot: MarketSnapshot;
  details?: { mode: "live" | "practice" | "alert"; fill?: PracticeFill } | null;
  txSignature: string | null;
  error: string | null;
  createdAt: Date;
}

export function createRepo(db: Db) {
  return {
    async monitorStatus() {
      const [row] = await db.select().from(monitorHealth).where(eq(monitorHealth.id, "main"));
      return row ?? null;
    },
    async acquireMonitor(owner: string, now: Date, liveEnabled: boolean) {
      const leaseUntil = new Date(now.getTime() + 90_000);
      await db.insert(monitorHealth).values({ id: "main", owner, leaseUntil, liveEnabled }).onConflictDoNothing();
      const rows = await db.update(monitorHealth).set({ owner, leaseUntil, liveEnabled, lastAttempt: now }).where(and(eq(monitorHealth.id, "main"), or(eq(monitorHealth.owner, owner), lt(monitorHealth.leaseUntil, now)))).returning();
      return rows.length === 1;
    },
    async renewMonitor(owner: string) {
      const rows = await db.update(monitorHealth).set({ leaseUntil: new Date(Date.now() + 90_000) }).where(and(eq(monitorHealth.id, "main"), eq(monitorHealth.owner, owner))).returning();
      return rows.length === 1;
    },
    async finishMonitor(owner: string, error?: string) {
      await db.update(monitorHealth).set(error ? { lastError: error } : { lastSuccess: new Date(), lastError: null }).where(and(eq(monitorHealth.id, "main"), eq(monitorHealth.owner, owner)));
    },
    async releaseMonitor(owner: string) {
      await db.update(monitorHealth).set({ leaseUntil: new Date(0), liveEnabled: false }).where(and(eq(monitorHealth.id, "main"), eq(monitorHealth.owner, owner)));
    },
    async upsertUser(wallet: string, delegated: boolean): Promise<void> {
      await db.insert(users).values({ wallet, delegated }).onConflictDoUpdate({ target: users.wallet, set: { delegated } });
    },

    async acknowledgeAlerts(wallet: string, at: Date) {
      await db.update(users).set({ alertsSeenAt: at }).where(and(eq(users.wallet, wallet), or(isNull(users.alertsSeenAt), lt(users.alertsSeenAt, at))));
    },

    /** Records a sign-in signature. false if it was already used (replay). */
    async consumeSignature(signature: string): Promise<boolean> {
      const rows = await db.insert(usedSignatures).values({ signature }).onConflictDoNothing().returning({ s: usedSignatures.signature });
      return rows.length === 1;
    },

    /** Create the user if missing; never changes an existing user's delegated flag. */
    async ensureUser(wallet: string): Promise<void> {
      await db.insert(users).values({ wallet }).onConflictDoNothing();
    },

    async getUser(wallet: string) {
      const [row] = await db.select().from(users).where(eq(users.wallet, wallet));
      return row;
    },

    async createRule(r: Omit<Rule, "id" | "status" | "createdAt" | "oddsMetSince">): Promise<Rule> {
      const [row] = await db.insert(rules).values(r).returning();
      return row;
    },

    async getLimits(wallet: string): Promise<Limits> {
      const [user] = await db.select().from(users).where(eq(users.wallet, wallet));
      return user?.limits ? parseLimits(user.limits) : { ...DEFAULT_LIMITS };
    },
    async saveLimits(wallet: string, limits: Limits) {
      await db.update(users).set({ limits: parseLimits(limits) }).where(eq(users.wallet, wallet));
    },
    async expireRule(id: string) {
      const rows = await db.update(rules).set({ status: "expired", oddsMetSince: null }).where(and(eq(rules.id, id), eq(rules.status, "armed"))).returning();
      return rows.length === 1;
    },
    async pauseLiveForWallet(wallet: string) {
      await db.update(rules).set({ status: "paused" }).where(and(eq(rules.ownerWallet, wallet), eq(rules.mode, "live"), eq(rules.status, "armed")));
    },

    async getPractice(wallet: string) {
      const [user] = await db.select().from(users).where(eq(users.wallet, wallet));
      return user?.practice ?? newPracticeAccount();
    },

    async simulateRule(rule: Rule, snapshot: MarketSnapshot, quote: (symbol: string) => Promise<Quote>): Promise<void> {
      await db.transaction(async tx => {
        const [user] = await tx.select().from(users).where(eq(users.wallet, rule.ownerWallet)).for("update");
        if (!user) throw new Error("Practice account unavailable.");
        const account = user.practice ?? newPracticeAccount();
        const symbols = [...new Set([...Object.keys(account.positions), rule.symbol])];
        const quotes = Object.fromEntries(await Promise.all(symbols.map(async s => [s, await quote(s)])));
        if (rule.expiresAt && new Date(rule.expiresAt).getTime() <= Date.now()) throw new RuleExpiredError();
        const result = simulateOrder(account, rule.symbol, rule.action, quotes, user.limits ? parseLimits(user.limits) : DEFAULT_LIMITS);
        await tx.update(users).set({ practice: result.account }).where(eq(users.wallet, rule.ownerWallet));
        await tx.update(rules).set({ status: "fired" }).where(eq(rules.id, rule.id));
        await tx.insert(fires).values({ ruleId: rule.id, marketSnapshot: snapshot, state: "simulated", details: { mode: "practice", fill: result.fill } });
      });
    },

    async getRule(id: string): Promise<Rule | undefined> {
      const [row] = await db.select().from(rules).where(eq(rules.id, id));
      return row;
    },

    async listRules(wallet: string): Promise<Rule[]> {
      return db.select().from(rules).where(eq(rules.ownerWallet, wallet)).orderBy(desc(rules.createdAt));
    },

    async listArmed(): Promise<Rule[]> {
      return db.select().from(rules).where(eq(rules.status, "armed"));
    },

    /** Atomic armed → firing. Exactly one caller wins. */
    async claimRule(id: string): Promise<boolean> {
      const won = await db
        .update(rules)
        .set({ status: "firing", claimedAt: new Date() })
        .where(and(eq(rules.id, id), eq(rules.status, "armed")))
        .returning({ id: rules.id });
      return won.length === 1;
    },

    async finishRule(
      id: string,
      status: "fired" | "failed" | "expired" | "unconfirmed",
      fire: { snapshot: MarketSnapshot; txSignature?: string; error?: string; details?: Fire["details"]; state?: Fire["state"] },
    ): Promise<void> {
      await db.transaction(async (tx) => {
        await tx.update(rules).set({ status }).where(eq(rules.id, id));
        const state = fire.state ?? (status === "unconfirmed" ? "unconfirmed" : status === "expired" ? "expired" : fire.error ? "rejected" : fire.details?.mode === "alert" ? "alert" : "confirmed");
        const update = { state, error: fire.error ?? null, ...(fire.txSignature ? { txSignature: fire.txSignature } : {}), ...(fire.details ? { details: fire.details } : {}) };
        await tx.insert(fires).values({
          state,
          ruleId: id,
          marketSnapshot: fire.snapshot,
          txSignature: fire.txSignature ?? null,
          error: fire.error ?? null,
          details: fire.details ?? null,
        }).onConflictDoUpdate({ target: fires.ruleId, set: update });
      });
    },

    async recordSubmission(ruleId: string, snapshot: MarketSnapshot, submission: Submission) {
      await db.insert(fires).values({ ruleId, marketSnapshot: snapshot, txSignature: submission.signature, lastValidBlockHeight: submission.lastValidBlockHeight, state: "submitted", details: { mode: "live" } });
    },
    async pendingExecutions() {
      return db.select({ fire: fires, rule: rules }).from(fires).innerJoin(rules, eq(fires.ruleId, rules.id)).where(inArray(fires.state, ["submitted", "unconfirmed"]));
    },
    async hasUnresolvedLive(wallet: string) {
      const rows = await db.select({ id: rules.id }).from(rules).leftJoin(fires, eq(fires.ruleId, rules.id)).where(and(eq(rules.ownerWallet, wallet), eq(rules.mode, "live"), or(inArray(rules.status, ["firing", "unconfirmed"]), inArray(fires.state, ["submitted", "unconfirmed"])))).limit(1);
      return rows.length > 0;
    },
    async markStalledClaims(now: Date) {
      await db.update(rules).set({ status: "unconfirmed" }).where(and(eq(rules.status, "firing"), lt(rules.claimedAt, new Date(now.getTime() - 120_000)), notExists(db.select({ id: fires.id }).from(fires).where(eq(fires.ruleId, rules.id)))));
    },

    /** Pause an armed rule, or re-arm a paused one. Any other state is left alone. Re-arming restarts the odds hold. */
    async setStatus(id: string, status: "armed" | "paused"): Promise<void> {
      const from = status === "armed" ? "paused" : "armed";
      const set = status === "armed" ? { status, oddsMetSince: null } : { status };
      await db.update(rules).set(set).where(and(eq(rules.id, id), eq(rules.status, from)));
    },

    /** When an odds rule's line was first seen crossed (null: not crossed). Only touches armed rules. */
    async setOddsMetSince(id: string, at: Date | null): Promise<void> {
      await db.update(rules).set({ oddsMetSince: at }).where(and(eq(rules.id, id), eq(rules.status, "armed")));
    },

    async pauseAllForWallet(wallet: string): Promise<void> {
      await db.update(rules).set({ status: "paused" }).where(and(eq(rules.ownerWallet, wallet), eq(rules.status, "armed")));
    },

    async listFires(wallet: string): Promise<(Fire & { rule: Rule })[]> {
      const rows = await db
        .select({ fire: fires, rule: rules })
        .from(fires)
        .innerJoin(rules, eq(fires.ruleId, rules.id))
        .where(eq(rules.ownerWallet, wallet))
        .orderBy(desc(fires.createdAt));
      return rows.map(({ fire, rule }) => ({ ...fire, rule }));
    },
  };
}

export type Repo = ReturnType<typeof createRepo>;
