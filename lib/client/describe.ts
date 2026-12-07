import type { Action, Trigger } from "../types";

export function describeTrigger(t: Trigger): string {
  switch (t.kind) {
    case "resolves_yes":
      return "resolves YES";
    case "resolves_no":
      return "resolves NO";
    case "odds_above":
      return `goes above ${t.pct}%`;
    case "odds_below":
      return `drops below ${t.pct}%`;
  }
}

export function describeAction(a: Action, symbol: string): string {
  switch (a.kind) {
    case "notify":
      return "send an in-app alert";
    case "open_long":
      return `open a $${a.notionalUsdc} long on ${symbol}`;
    case "open_short":
      return `open a $${a.notionalUsdc} short on ${symbol}`;
    case "close":
      return `close my ${symbol} position`;
    case "reduce":
      return `cut my ${symbol} position by ${a.pct}%`;
  }
}
