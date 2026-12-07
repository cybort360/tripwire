"use client";

import { marketTitleParts } from "@/lib/client/market-title";
import { describeAction, describeTrigger } from "@/lib/client/describe";
import type { MarketSnapshot, Rule } from "@/lib/types";
import { Icon } from "./Icon";

export interface FireRow {
  id: string;
  createdAt: string;
  state?: "submitted" | "confirmed" | "rejected" | "unconfirmed" | "simulated" | "alert" | "expired";
  details?: { mode: string; fill?: { price: number; baseUnits: number; realizedPnl: number } } | null;
  txSignature: string | null;
  error: string | null;
  marketSnapshot: MarketSnapshot;
  rule: Rule;
}
export function FireLog({ fires }: { fires: FireRow[] }) {
  if (!fires.length) return <div className="empty-state"><h3>No activity yet</h3><p>Alerts, simulated fills, and live transaction outcomes appear here.</p></div>;
  return <div className="execution-list"><div className="record-columns" aria-hidden="true"><span>Market / time</span><span>Action / mode</span><span>Outcome</span></div>{fires.map(f => {
    const s = f.marketSnapshot;
    const title = marketTitleParts(f.rule.marketTitle);
    const state = f.state ?? (f.error ? "rejected" : f.txSignature ? "confirmed" : "expired");
    const pending = state === "submitted" || state === "unconfirmed";
    const successful = state === "confirmed" || state === "simulated" || state === "alert";
    const outcome = { submitted: "Submitted", confirmed: "Transaction confirmed", rejected: "Rejected", unconfirmed: "Unconfirmed", simulated: "Simulated", alert: "Alert", expired: "Expired" }[state];
    const fill = f.details?.fill;
    return <article className="execution" key={f.id}>
      <div className="record-signal"><h3>{title.event}</h3>{title.outcome && <p className="record-outcome">{title.outcome}</p>}<time dateTime={f.createdAt}>{new Date(f.createdAt).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</time></div>
      <div className="record-order"><span className={`mode-label mode-${f.rule.mode ?? "live"}`}>{f.rule.mode ?? "live"}</span><p>{describeAction(f.rule.action, f.rule.symbol)}</p></div>
      <div className="record-state"><span className={`status-badge ${successful ? "fired" : pending ? "firing" : state === "rejected" ? "failed" : "expired"}`}>{outcome}</span></div>
      <div className="execution-body">
      <div className="execution-snapshot"><span>Market snapshot</span><strong>{s.result ? `Resolved ${s.result.toUpperCase()}` : s.yesProb !== null ? `YES ${(s.yesProb * 100).toFixed(1)}%` : s.status}</strong></div>
      {state === "simulated" && fill && <p className="field-help">Simulated {fill.baseUnits.toLocaleString()} units at ${fill.price.toLocaleString()}. Realized virtual P&amp;L: ${fill.realizedPnl.toFixed(2)}. No transaction submitted.</p>}
      {state === "alert" && <p className="field-help">Your condition matched. No trade was placed.</p>}
      {pending && <div className="inline-caution"><p>Checking the existing transaction. Further live orders for this wallet wait until the outcome is known. No automatic resubmission.</p></div>}
      {state === "confirmed" && <p className="field-help">Transaction confirmed on-chain. Check Phoenix for filled size and remaining exposure.</p>}
      {f.txSignature && <a className="transaction-link" href={`https://solscan.io/tx/${f.txSignature}`} target="_blank" rel="noreferrer">{state === "confirmed" ? "View confirmed transaction" : "Check transaction on Solscan"}<Icon name="external"/></a>}
      {f.error && <details className="rule-details"><summary>Execution details <Icon name="chevron"/></summary><p className="technical-error">{f.error}</p></details>}
      <details className="rule-details"><summary>Trigger details <Icon name="chevron"/></summary><p>{describeTrigger(f.rule.trigger)}</p><p className="numeric">{s.marketId}</p></details>
      </div>
    </article>;
  })}</div>;
}
