import { boolean, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import type { Limits } from "../plan-order";
import type { PracticeAccount, PracticeFill } from "../practice";
import type { Action, MarketSnapshot, RuleStatus, RuleMode, Trigger } from "../types";

export const users = pgTable("users", {
  wallet: text("wallet").primaryKey(),
  limits: jsonb("limits").$type<Limits>(),
  alertsSeenAt: timestamp("alerts_seen_at", { withTimezone: true }),
  practice: jsonb("practice").$type<PracticeAccount>(),
  delegated: boolean("delegated").notNull().default(false),
  subaccountIndex: integer("subaccount_index").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const rules = pgTable(
  "rules",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerWallet: text("owner_wallet").notNull().references(() => users.wallet),
    marketId: text("market_id").notNull(),
    marketTitle: text("market_title").notNull(),
    trigger: jsonb("trigger").$type<Trigger>().notNull(),
    symbol: text("symbol").notNull(),
    action: jsonb("action").$type<Action>().notNull(),
    mode: text("mode").$type<RuleMode>().notNull().default("live"),
    status: text("status").$type<RuleStatus>().notNull().default("armed"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
    oddsMetSince: timestamp("odds_met_since", { withTimezone: true }),
  },
  (t) => [index("rules_status_idx").on(t.status), index("rules_owner_idx").on(t.ownerWallet)],
);

export const fires = pgTable("fires", {
  state: text("state").$type<"submitted" | "confirmed" | "rejected" | "unconfirmed" | "simulated" | "alert" | "expired">().notNull().default("expired"),
  lastValidBlockHeight: text("last_valid_block_height"),
  id: uuid("id").primaryKey().defaultRandom(),
  ruleId: uuid("rule_id").notNull().references(() => rules.id),
  marketSnapshot: jsonb("market_snapshot").$type<MarketSnapshot>().notNull(),
  details: jsonb("details").$type<{ mode: RuleMode; fill?: PracticeFill }>(),
  txSignature: text("tx_signature"),
  error: text("error"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [uniqueIndex("fires_rule_unique").on(t.ruleId)]);

/** Sign-in signatures already used, so a captured signature can't be replayed. */
export const usedSignatures = pgTable("used_signatures", {
  signature: text("signature").primaryKey(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Shared worker lease and durable health record, never inferred from page refreshes. */
export const monitorHealth = pgTable("monitor_health", {
  id: text("id").primaryKey(),
  owner: text("owner").notNull(),
  leaseUntil: timestamp("lease_until", { withTimezone: true }).notNull(),
  lastAttempt: timestamp("last_attempt", { withTimezone: true }),
  lastSuccess: timestamp("last_success", { withTimezone: true }),
  lastError: text("last_error"),
  liveEnabled: boolean("live_enabled").notNull().default(false),
});
