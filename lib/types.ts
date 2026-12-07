export type Trigger =
  | { kind: "resolves_yes" }
  | { kind: "resolves_no" }
  | { kind: "odds_above"; pct: number } // integer 1..99
  | { kind: "odds_below"; pct: number };

export type Action =
  | { kind: "notify" }
  | { kind: "open_long" | "open_short"; notionalUsdc: number }
  | { kind: "close" }
  | { kind: "reduce"; pct: number }; // 1..100

export type RuleMode = "live" | "practice" | "alert";

export type RuleStatus = "armed" | "firing" | "fired" | "failed" | "paused" | "expired" | "unconfirmed";

export interface Rule {
  id: string;
  ownerWallet: string;
  marketId: string;
  marketTitle: string;
  trigger: Trigger;
  symbol: string;
  action: Action;
  status: RuleStatus;
  mode?: RuleMode;
  expiresAt?: Date | null;
  createdAt: Date;
  /** Odds triggers: when the odds were first seen past the line in the current run. null when not past it. */
  oddsMetSince: Date | null;
}

export interface MarketSnapshot {
  marketId: string;
  status: "open" | "closed" | "cancelled";
  result: null | "yes" | "no";
  /** 0..1, midpoint of buy/sell YES. null when the market publishes no prices (Jupiter Forecast rounds). */
  yesProb: number | null;
  fetchedAt: Date;
  closesAt?: string | null;
  opensAt?: string | null;
}

function isObject(x: unknown): x is Record<string, unknown> {
  return typeof x === "object" && x !== null;
}

function isIntIn(n: unknown, min: number, max: number): n is number {
  return typeof n === "number" && Number.isInteger(n) && n >= min && n <= max;
}

export function parseTrigger(x: unknown): Trigger {
  if (!isObject(x)) throw new Error("trigger must be an object");
  switch (x.kind) {
    case "resolves_yes":
    case "resolves_no":
      return { kind: x.kind };
    case "odds_above":
    case "odds_below":
      if (!isIntIn(x.pct, 1, 99)) throw new Error("odds must be a whole number from 1 to 99");
      return { kind: x.kind, pct: x.pct };
    default:
      throw new Error(`unknown trigger: ${String(x.kind)}`);
  }
}

export function parseAction(x: unknown): Action {
  if (!isObject(x)) throw new Error("action must be an object");
  switch (x.kind) {
    case "notify":
      return { kind: "notify" };
    case "open_long":
    case "open_short":
      if (typeof x.notionalUsdc !== "number" || !Number.isFinite(x.notionalUsdc) || x.notionalUsdc <= 0) {
        throw new Error("size must be more than $0");
      }
      return { kind: x.kind, notionalUsdc: x.notionalUsdc };
    case "close":
      return { kind: "close" };
    case "reduce":
      if (!isIntIn(x.pct, 1, 100)) throw new Error("reduce must be a whole percent from 1 to 100");
      return { kind: "reduce", pct: x.pct };
    default:
      throw new Error(`unknown action: ${String(x.kind)}`);
  }
}
