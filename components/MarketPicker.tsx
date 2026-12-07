"use client";
import { useEffect, useState } from "react";
import type { EventSummary } from "@/lib/jupiter";
import { currentChoice, MARKET_REFRESH_MS } from "@/lib/market-freshness";
import { useMarketClock } from "@/lib/client/market-clock";

export interface PickedMarket { marketId: string; title: string; hasOdds: boolean; yesProb: number | null; closesAt?: string; checkedAt?: string; shortRound?: boolean }
interface LiveRound { marketId: string; title: string; closesAt: string; checkedAt: string }
export function MarketPicker({ onPick, onClose, initialQuery = "" }: { onPick: (m: PickedMarket) => void; onClose: () => void; initialQuery?: string }) {
  const now = useMarketClock();
  const [q, setQ] = useState(initialQuery);
  const [live, setLive] = useState<LiveRound[]>([]);
  const [result, setResult] = useState<{ query: string; events: EventSummary[]; error?: string } | null>(null);
  const [liveError, setLiveError] = useState(false);
  const query = q.trim();
  useEffect(() => {
    const controller = new AbortController();
    let busy = false;
    async function refresh() {
      if (busy || document.visibilityState === "hidden") return;
      busy = true;
      try {
        const res = await fetch("/api/markets/live", { cache: "no-store", signal: controller.signal });
        if (!res.ok) throw new Error();
        const data = await res.json();
        if (!controller.signal.aborted) { setLive(Array.isArray(data) ? data : []); setLiveError(false); }
      } catch { if (!controller.signal.aborted) { setLive([]); setLiveError(true); } } finally { busy = false; }
    }
    void refresh();
    const timer = setInterval(() => void refresh(), MARKET_REFRESH_MS);
    const focus = () => void refresh();
    window.addEventListener("focus", focus); document.addEventListener("visibilitychange", focus);
    return () => { controller.abort(); clearInterval(timer); window.removeEventListener("focus", focus); document.removeEventListener("visibilitychange", focus); };
  }, []);
  useEffect(() => {
    if (query.length < 2) return;
    const controller = new AbortController();
    let busy = false;
    async function refresh() {
      if (busy || document.visibilityState === "hidden") return;
      busy = true;
      try {
        const res = await fetch(`/api/markets/search?q=${encodeURIComponent(query)}`, { cache: "no-store", signal: controller.signal });
        const body = await res.json();
        if (!res.ok) throw new Error(body.error ?? "Current search unavailable. Retry shortly.");
        if (!controller.signal.aborted) setResult({ query, events: Array.isArray(body) ? body : [] });
      } catch (e) { if (!controller.signal.aborted) setResult({ query, events: [], error: e instanceof Error ? e.message : "Search unavailable." }); } finally { busy = false; }
    }
    const first = setTimeout(() => void refresh(), 350);
    const timer = setInterval(() => void refresh(), MARKET_REFRESH_MS);
    const focus = () => void refresh();
    window.addEventListener("focus", focus); document.addEventListener("visibilitychange", focus);
    return () => { controller.abort(); clearTimeout(first); clearInterval(timer); window.removeEventListener("focus", focus); document.removeEventListener("visibilitychange", focus); };
  }, [query]);
  const shown = (result?.query === query ? result.events : []).map(e => ({ ...e, markets: e.markets.filter(m => m.status === "open" && !m.result && currentChoice(m, now)) })).filter(e => e.markets.length);
  const rounds = live.filter(m => currentChoice(m, now));
  const searching = query.length >= 2 && result?.query !== query;
  function choose(m: PickedMarket) { if (currentChoice(m)) onPick(m); }
  return <div className="picker" role="region" aria-label="Choose a prediction market" onKeyDown={e => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } }}>
    <div className="picker-top"><h3>Choose a market</h3><button type="button" className="quiet" onClick={onClose}>Close</button></div>
    <label className="sr-only" htmlFor="market-search">Search Jupiter markets</label><input id="market-search" type="search" autoFocus placeholder="Search CPI, Fed, earnings, BTC…" value={q} onChange={e => setQ(e.target.value)}/>
    {searching && <p className="field-help" role="status">Checking Jupiter…</p>}
    {result?.query === query && result.error && <p className="error" role="alert">{result.error}</p>}
    {query.length >= 2 && !searching && !result?.error && !shown.length && <p className="field-help" role="status">No current markets available. Try another search.</p>}
    {query.length < 2 && <p className="field-help">Search with at least two characters, or choose a current round.</p>}
    {query.length < 2 && liveError && <p className="field-help">Current rounds unavailable. Search for another market.</p>}
    <ul>{query.length < 2 && rounds.length > 0 && <><li className="group">Current BTC rounds</li>{rounds.map(m => <li key={m.marketId}><button type="button" onClick={() => choose({ ...m, shortRound: true, hasOdds: false, yesProb: null })}><span>{m.title}</span><span className="odds">{new Date(m.closesAt).toLocaleTimeString([], {hour:"numeric",minute:"2-digit"})}</span></button></li>)}</>}
    {shown.map(e => <li key={e.eventId}><div className="group">{e.title}</div><ul>{e.markets.map(m => <li key={m.marketId}><button type="button" onClick={() => choose({ marketId: m.marketId, title: `${e.title}: ${m.title}`, hasOdds: m.yesProb !== null, yesProb: m.yesProb, closesAt: m.closesAt ?? undefined, checkedAt: m.checkedAt })}><span>{m.title}</span><span className="odds">{m.yesProb === null ? "Result" : `${Math.round(m.yesProb * 100)}% YES`}</span></button></li>)}</ul></li>)}</ul>
  </div>;
}
