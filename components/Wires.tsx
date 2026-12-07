"use client";

import { useEffect, useState } from "react";
import { useMarketClock } from "@/lib/client/market-clock";
import { timeIsFresh } from "@/lib/market-freshness";
import { marketTitleParts } from "@/lib/client/market-title";
import { DEFAULT_LIMITS, type Limits } from "@/lib/plan-order";
import { describeAction, describeTrigger } from "@/lib/client/describe";
import type { MarketSnapshot, Rule } from "@/lib/types";
import { Icon } from "./Icon";

type Snap = Omit<MarketSnapshot, "fetchedAt"> & { fetchedAt: string };
type Filter = "active" | "paused" | "completed" | "all";
function group(r: Rule): Filter { return r.status === "armed" || r.status === "firing" || r.status === "unconfirmed" ? "active" : r.status === "paused" ? "paused" : "completed"; }
function statusLine(r: Rule, s: Snap | undefined, unavailable: boolean): string {
  if (r.status === "unconfirmed") return "Transaction outcome needs review. Further live orders wait for reconciliation.";
  if (r.status === "fired" && r.mode === "alert") return "Condition matched. Your alert is saved in Activity.";
  if (r.status === "fired" && r.mode === "practice") return "Simulated order completed. No transaction was submitted.";
  if (r.status === "fired") return "Order confirmed. Transaction details are in the execution log.";
  if (r.status === "failed") return "Execution needs review. Open the execution log for details.";
  if (r.status === "expired") return "Rule expired or the market ended without a matching condition.";
  if (r.status === "paused") return "Monitoring paused. Re-arm to resume.";
  if (r.status === "firing") return "Order submission in progress. Check Phoenix before taking further action.";
  if (unavailable || !s) return "Waiting for current market data.";
  if (s.result) {
    const matched = (r.trigger.kind === "resolves_yes" && s.result === "yes") || (r.trigger.kind === "resolves_no" && s.result === "no");
    return matched ? "Matching result received. Waiting for the worker." : "Market resolved. Waiting for the worker to update this rule.";
  }
  if (r.oddsMetSince) return "Threshold observed. Waiting for the worker’s 30-second hold check.";
  return s.status === "open" ? "Monitoring the market for your condition." : "Market closed. Waiting for the final result.";
}

export function Wires({ rules, limits = DEFAULT_LIMITS, onChange }: { rules: Rule[]; limits?: Limits; onChange: () => void | Promise<void> }) {
  const now = useMarketClock();
  const [filter, setFilter] = useState<Filter>("active");
  const [snaps, setSnaps] = useState<Record<string, Snap>>({});
  const [unavailable, setUnavailable] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const armedIds = [...new Set(rules.filter(r => r.status === "armed").map(r => r.marketId))].slice(0, 10).join(",");
  useEffect(() => {
    if (!armedIds) return;
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch(`/api/markets/live?ids=${encodeURIComponent(armedIds)}`, { cache: "no-store" });
        if (!res.ok) throw new Error("Market data unavailable");
        const body = await res.json();
        if (!cancelled) { setSnaps(body); setUnavailable(false); }
      } catch { if (!cancelled) setUnavailable(true); }
    }
    void load();
    const timer = setInterval(() => void load(), 20_000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [armedIds]);
  async function setStatus(id: string, status: "armed" | "paused") {
    setBusy(id); setError(null);
    try {
      const res = await fetch(`/api/rules/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status }) });
      if (!res.ok) { const body = await res.json(); throw new Error(body.error ?? "Rule update failed. Retry."); }
      await onChange();
    } catch (e) { setError((e as Error).message); } finally { setBusy(null); }
  }
  async function pauseAll() {
    setBusy("all"); setError(null);
    try {
      const res = await fetch("/api/rules/pause-all", { method: "POST" });
      if (!res.ok) throw new Error("Unable to pause rules. Please retry.");
      await onChange();
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to pause rules."); } finally { setBusy(null); }
  }
  const shown = rules.filter(r => filter === "all" || group(r) === filter);
  return <div className="rules-view">
    {rules.some(r => r.status === "armed") && <div className="pause-all-row"><p>Pause monitoring across all rule modes. Submitted orders continue.</p><button className="quiet" disabled={busy !== null} onClick={() => void pauseAll()}>{busy === "all" ? "Pausing…" : "Pause all rules"}</button></div>}
    <div className="rule-filters" role="group" aria-label="Filter rules">{(["active", "paused", "completed", "all"] as const).map(value => <button key={value} aria-pressed={filter === value} onClick={() => setFilter(value)}>{value === "active" ? "Active" : value === "paused" ? "Paused" : value === "completed" ? "Completed" : "All"}<span>{rules.filter(r => value === "all" || group(r) === value).length}</span></button>)}</div>
    {error && <p className="inline-error" role="alert">{error}</p>}
    {shown.length === 0 && <div className="empty-state"><h3>{rules.length ? `No ${filter === "all" ? "" : filter + " "}rules` : "No tripwires yet"}</h3><p>{rules.length ? "Choose another filter to view your other rules." : "Create your first rule in the editor. Armed rules and their current conditions appear here."}</p></div>}
    {shown.length > 0 && <div className="record-columns" aria-hidden="true"><span>Market / condition</span><span>Action / mode</span><span>Status</span></div>}
    <ul className="wires">{shown.map(r => {
      const title = marketTitleParts(r.marketTitle);
      const candidate = snaps[r.marketId];
      const snapshot = candidate && timeIsFresh(candidate.fetchedAt, now) ? candidate : undefined;
      const live = r.status === "armed" && !unavailable ? snapshot : undefined;
      const current = live ? live.result ? `Resolved ${live.result.toUpperCase()}` : live.yesProb !== null ? `YES ${(live.yesProb * 100).toFixed(1)}%` : live.status === "open" ? "Market open" : "Awaiting result" : null;
      return <li className="wire" key={r.id}>
        <div className="record-signal"><h3>{title.event}</h3>{title.outcome && <p className="record-outcome">{title.outcome}</p>}<div className="rule-condition"><span>{describeTrigger(r.trigger).replace("goes above", "YES odds above").replace("drops below", "YES odds below")}</span>{current && <span className="current-odds">{current}</span>}</div></div>
        <div className="record-order"><span className={`mode-label mode-${r.mode ?? "live"}`}>{r.mode ?? "live"}</span><p className={r.action.kind === "open_short" ? "short-text" : "trade-text"}>{describeAction(r.action, r.symbol)}</p></div>
        <div className="record-state"><span className={`status-badge ${r.status}`}>{r.status === "firing" ? "Submitting" : r.status === "fired" ? r.mode === "practice" ? "Simulated" : r.mode === "alert" ? "Alert sent" : "Confirmed" : r.status}</span>{(r.status === "armed" || r.status === "paused") && <button className="quiet" disabled={busy !== null} onClick={() => void setStatus(r.id, r.status === "armed" ? "paused" : "armed")}>{busy === r.id ? "Saving…" : r.status === "armed" ? "Pause" : "Re-arm"}</button>}</div>
        <p className="record-note">{statusLine(r, snapshot, unavailable)}</p>
        <details className="rule-details"><summary>{r.mode === "alert" ? "Alert details" : "Order details"} <Icon name="chevron" /></summary><dl><div><dt>Expires</dt><dd>{r.expiresAt ? new Date(r.expiresAt).toLocaleString() : "No time limit"}</dd></div><div><dt>Execution</dt><dd>Once per rule</dd></div><div><dt>{r.mode === "alert" ? "Delivery" : "Price limit"}</dt><dd>{r.mode === "alert" ? "In-app inbox" : r.action.kind === "close" || r.action.kind === "reduce" ? `${limits.closeSlippage * 100}% · Reduce-only` : `${limits.openSlippage * 100}% from mark`}</dd></div><div><dt>Market</dt><dd>{r.symbol}</dd></div><div><dt>Prediction market ID</dt><dd className="numeric">{r.marketId}</dd></div></dl></details>
      </li>;
    })}</ul>
  </div>;
}
