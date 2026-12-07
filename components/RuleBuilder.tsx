"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { DEFAULT_LIMITS, type Limits } from "@/lib/plan-order";
import { useMarketClock } from "@/lib/client/market-clock";
import { MARKET_REFRESH_MS, snapshotIsOpen, timeIsFresh } from "@/lib/market-freshness";
import type { MarketSnapshot } from "@/lib/types";
import { readApiJson } from "@/lib/client/http";
import { ruleSummary } from "@/lib/rule-summary";
import type { RuleMode, Action } from "@/lib/types";
import { MarketPicker, type PickedMarket } from "./MarketPicker";
import { Icon } from "./Icon";
import { SelectField } from "./SelectField";
import { SymbolField } from "./SymbolField";

export type TriggerKind = "resolves_yes" | "resolves_no" | "odds_above" | "odds_below";
export type ActionKind = "open_long" | "open_short" | "close" | "reduce";
export interface Draft {
  market?: PickedMarket | null;
  query?: string;
  trigger: TriggerKind;
  pct: number;
  action: ActionKind;
  symbol: string;
  amount: number;
}
export const BLANK_DRAFT: Draft = { trigger: "resolves_yes", pct: 60, action: "open_long", symbol: "SOL", amount: 10 };

export function RuleBuilder({ canArm, limits = DEFAULT_LIMITS, mode = "live", signedIn = false, onArmed, initial = BLANK_DRAFT, onSymbolChange, advancedContent }: { canArm: boolean; limits?: Limits; mode?: RuleMode; signedIn?: boolean; onArmed: () => void; initial?: Draft; onSymbolChange?: (symbol: string) => void; advancedContent?: ReactNode }) {
  const [market, setMarket] = useState<PickedMarket | null>(initial.market ?? null);
  const [picking, setPicking] = useState(initial.query !== undefined && !initial.market);
  const [trigger, setTrigger] = useState<TriggerKind>(initial.trigger);
  const [pct, setPct] = useState(initial.pct);
  const [action, setAction] = useState<ActionKind>(initial.action);
  const [symbol, setSymbol] = useState(initial.symbol);
  const [notional, setNotional] = useState(initial.action === "reduce" ? 10 : initial.amount);
  const [reduction, setReduction] = useState(initial.action === "reduce" ? initial.amount : 50);
  const [expiry, setExpiry] = useState("86400");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const now = useMarketClock();
  const [verification, setVerification] = useState<(Omit<MarketSnapshot, "fetchedAt"> & { fetchedAt: string }) | null>(null);
  const [verificationError, setVerificationError] = useState(false);
  const [marketRetry, setMarketRetry] = useState(0);
  const oddsTrigger = trigger === "odds_above" || trigger === "odds_below";
  const marketId = market?.marketId;
  const latest = verification?.marketId === marketId ? verification : null;
  const marketReady = !!latest && !verificationError && snapshotIsOpen(latest, now) && (!oddsTrigger || latest.yesProb !== null);
  const hasOdds = latest ? latest.yesProb !== null : market?.hasOdds ?? false;
  const yesProb = marketReady ? latest!.yesProb : null;
  const amount = action === "reduce" ? reduction : notional;

  useEffect(() => { onSymbolChange?.(symbol); }, [symbol, onSymbolChange]);
  useEffect(() => {
    if (!marketId) return;
    const controller = new AbortController();
    let busy = false;
    async function refresh() {
      if (busy || document.visibilityState === "hidden") return;
      busy = true;
      try {
        const res = await fetch(`/api/markets/live?ids=${encodeURIComponent(marketId!)}`, { cache: "no-store", signal: controller.signal });
        const data = await res.json();
        if (!res.ok || !data[marketId!]) throw new Error("Market data unavailable");
        if (!controller.signal.aborted) { setVerification(data[marketId!]); setVerificationError(false); }
      } catch { if (!controller.signal.aborted) { setVerification(null); setVerificationError(true); } } finally { busy = false; }
    }
    void refresh();
    const timer = setInterval(() => void refresh(), MARKET_REFRESH_MS);
    const focus = () => void refresh();
    window.addEventListener("focus", focus); document.addEventListener("visibilitychange", focus);
    return () => { controller.abort(); clearInterval(timer); window.removeEventListener("focus", focus); document.removeEventListener("visibilitychange", focus); };
  }, [marketId, marketRetry]);
  function pick(m: PickedMarket) {
    setMarket(m); setPicking(false); setError(null); setSuccess(false); setVerificationError(false);
    if (!m.hasOdds && oddsTrigger) setTrigger("resolves_yes");
  }
  async function arm(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!market || !canArm || !marketReady || busy) return;
    setBusy(true); setError(null); setSuccess(false);
    try {
      const res = await fetch("/api/rules", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ rule: { mode, expiresAt: expiry === "never" ? null : new Date(Date.now() + Number(expiry) * 1000).toISOString(), marketId: market.marketId, marketTitle: market.title, trigger: oddsTrigger ? { kind: trigger, pct } : { kind: trigger }, symbol, action: mode === "alert" ? { kind: "notify" } : action === "open_long" || action === "open_short" ? { kind: action, notionalUsdc: notional } : action === "reduce" ? { kind: "reduce", pct: reduction } : { kind: "close" } } }) });
      await readApiJson<unknown>(res, "Unable to save this rule. Please retry.");
      setMarket(null); setSuccess(true); onArmed();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  const selectedAction: Action = mode === "alert" ? { kind: "notify" } : action === "open_long" || action === "open_short" ? { kind: action, notionalUsdc: notional } : action === "reduce" ? { kind: "reduce", pct: reduction } : { kind: "close" };
  return <div className="builder"><form id="rule-create-form" onSubmit={arm}>
    <fieldset disabled={busy}><legend className="sr-only">Prediction signal</legend><div className="section-label"><h3>When <span>Jupiter signal</span></h3><span>{market ? !marketReady ? "Awaiting verification" : yesProb === null ? "Result market" : `YES ${(yesProb * 100).toFixed(1)}%` : "Choose a market"}</span></div>
      <label className="field-label" id="market-label">Prediction market</label><button className={`market-select field ${market ? "" : "placeholder"}`} type="button" aria-labelledby="market-label market-choice-text" aria-expanded={picking} onClick={() => setPicking(p => !p)}><span id="market-choice-text">{market?.title ?? "Search Jupiter prediction markets"}</span><Icon name="chevron" /></button>
      {picking && <MarketPicker initialQuery={initial.query} onPick={pick} onClose={() => setPicking(false)} />}
      <div className={`field-grid ${oddsTrigger ? "" : "single"}`}><div><label className="field-label" htmlFor="trigger">Trigger condition</label><SelectField id="trigger" label="Trigger condition" value={trigger} disabled={busy} onValueChange={value => setTrigger(value as TriggerKind)} options={[
        { value: "resolves_yes", label: "Resolves YES", description: "Wait for a final YES outcome" },
        { value: "resolves_no", label: "Resolves NO", description: "Wait for a final NO outcome" },
        { value: "odds_above", label: "YES odds above (%)", description: market !== null && !hasOdds ? "Odds unavailable for this market" : "Trigger above your percentage", disabled: market !== null && !hasOdds },
        { value: "odds_below", label: "YES odds below (%)", description: market !== null && !hasOdds ? "Odds unavailable for this market" : "Trigger below your percentage", disabled: market !== null && !hasOdds },
      ]}/></div>{oddsTrigger && <div><label className="field-label" htmlFor="threshold">Threshold (%)</label><input id="threshold" className="field numeric" type="number" required min={1} max={99} step={1} value={pct} onChange={e => setPct(Number(e.target.value))} /></div>}</div>
      <p className="field-help">{oddsTrigger ? `Strict comparison (${trigger === "odds_above" ? ">" : "<"} ${pct}%). The worker checks for a 30-second hold before execution.` : "Waits for the final YES or NO result. Markets without odds support resolution triggers."}</p>
    </fieldset>
    {market && !marketReady && <div className="source-verification" role="status"><p>{verificationError ? "Current Jupiter data unavailable. Saving is paused." : latest && oddsTrigger && latest.yesProb === null ? "Current odds unavailable. Choose a final-result trigger." : latest && (!timeIsFresh(latest.fetchedAt, now) || latest.status === "open" && latest.result === null) ? "Rechecking current market data…" : latest ? "This market is no longer open. Choose a current market." : "Checking this market with Jupiter…"}</p><button type="button" className="quiet" onClick={() => setMarketRetry(n => n + 1)}><Icon name="refresh"/>Recheck market</button></div>}
    {mode !== "alert" && <><div className="flow-divider" aria-hidden="true"/>
    <fieldset disabled={busy}><legend className="sr-only">Phoenix order</legend><div className="section-label"><h3>Then <span>{mode === "practice" ? "Simulated order" : "Phoenix order"}</span></h3><span>Perpetual futures</span></div><div className="field-grid"><div><label className="field-label" htmlFor="phoenix-symbol">Phoenix market</label><SymbolField value={symbol} onValueChange={setSymbol} disabled={busy}/></div><div><label className="field-label" htmlFor="trade-action">Trade action</label><SelectField id="trade-action" label="Trade action" value={action} onValueChange={value => setAction(value as ActionKind)} disabled={busy} options={[
        { value: "open_long", label: "Open long", description: "Buy perpetual exposure" },
        { value: "open_short", label: "Open short", description: "Sell perpetual exposure" },
        { value: "close", label: "Close position", description: "Close the existing position" },
        { value: "reduce", label: "Reduce position", description: "Close a percentage of your position" },
      ]}/></div></div>
      {action !== "close" && <div className="amount-field"><label className="field-label" htmlFor="trade-amount">{action === "reduce" ? "Reduce position (%)" : "Notional exposure (USDC)"}</label><input id="trade-amount" className="field numeric" type="number" required min={action === "reduce" ? 1 : 0.01} max={action === "reduce" ? 100 : limits.maxTotalNotionalUsdc} step={action === "reduce" ? 1 : 0.01} value={amount} onChange={e => action === "reduce" ? setReduction(Number(e.target.value)) : setNotional(Number(e.target.value))} /></div>}
      <p className="field-help">{action === "close" || action === "reduce" ? "Reduce-only. Requires an existing position in this market." : `Position exposure, separate from collateral. $${limits.maxTotalNotionalUsdc} total opening exposure cap.`}</p>
    </fieldset>
    </>}
    </form>
    <details className="rule-options"><summary>Expiry &amp; limits <span>{expiry === "never" ? "No expiry" : expiry === "3600" ? "1 hour" : expiry === "604800" ? "7 days" : "24 hours"}<Icon name="chevron"/></span></summary>
    <div className="expiry-field"><label className="field-label" htmlFor="rule-expiry">Rule expires</label><SelectField id="rule-expiry" label="Rule expires" value={expiry} onValueChange={setExpiry} disabled={busy} options={[{value:"3600",label:"In 1 hour"},{value:"86400",label:"In 24 hours"},{value:"604800",label:"In 7 days"},{value:"never",label:"No time limit"}]}/></div>
      {advancedContent}
    </details>
    <div className="rule-submit-area">
    <section className="order-review" aria-label={mode === "alert" ? "Alert preview" : "Rule preview"}><div><h3>{mode === "alert" ? "Alert preview" : "Rule preview"}</h3><span>{mode === "alert" ? "No trade" : action === "close" || action === "reduce" ? `${limits.closeSlippage * 100}% price limit · Reduce-only` : `${limits.openSlippage * 100}% price limit`}</span></div><p>{market ? ruleSummary(market.title, oddsTrigger ? { kind: trigger, pct } : { kind: trigger }, selectedAction, symbol, mode) : "Choose a prediction market to review your complete rule."}</p></section>
    <div className={`submit-mode mode-${mode}`}>{mode === "practice" ? "Practice · Virtual funds" : mode === "alert" ? "Alert · No trade" : "Live · Real funds"}</div>
    <button className="arm" type="submit" form="rule-create-form" disabled={!canArm || !market || !marketReady || busy}><Icon name="bolt" />{busy ? "Saving rule…" : mode === "practice" ? "Start practice rule" : mode === "alert" ? "Create alert" : "Arm rule"}</button>
    <p className="arm-help">{!signedIn ? "Connect your wallet and sign in to save this rule." : !canArm ? "Grant trading permission above to arm this rule." : !market ? "Choose a prediction market above." : !marketReady ? "Current source verification is required before saving." : mode === "alert" ? "Sends one in-app alert when the condition matches. No trade." : mode === "practice" ? "Simulates once when the condition matches. Uses your virtual account." : "Executes once when the condition matches. Requires live execution to be enabled."}</p>
    {error && <p className="inline-error" role="alert">{error}</p>}{success && <p className="inline-success" role="status">Rule saved. Follow the status in your rules list.</p>}
    </div>
  </div>;
}
