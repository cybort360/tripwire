"use client";

import { useEffect, useState } from "react";
import { currentChoice, timeIsFresh, MARKET_REFRESH_MS } from "@/lib/market-freshness";
import { useMarketClock } from "@/lib/client/market-clock";
import type { EventSummary } from "@/lib/jupiter";
import { marketTitleParts } from "@/lib/client/market-title";
import { Icon, type IconName } from "./Icon";
import type { PickedMarket } from "./MarketPicker";
import { featuredToPicked, roundToPicked, type Featured, type LiveRound } from "./LiveMarkets";
import type { TriggerKind } from "./RuleBuilder";

type EventResult = EventSummary;
const categories = ["All markets", "Economy", "Crypto", "Companies"] as const;
type Category = typeof categories[number];
const queries: Record<Category, string> = { "All markets": "", Economy: "Fed", Crypto: "Bitcoin", Companies: "earnings" };

function topic(title: string): { label: string; icon: IconName; color: string } {
  if (/bitcoin|btc/i.test(title)) return { label: "Crypto", icon: "bitcoin", color: "orange" };
  if (/solana|ethereum|crypto|\beth\b/i.test(title)) return { label: "Crypto", icon: "analytics", color: "purple" };
  if (/cpi|inflation/i.test(title)) return { label: "Economy", icon: "chart", color: "teal" };
  if (/fed|rate cut|interest/i.test(title)) return { label: "Economy", icon: "bank", color: "blue" };
  if (/recession|gdp|economy/i.test(title)) return { label: "Economy", icon: "chart", color: "teal" };
  if (/nvidia|earnings|ceo|company|tesla/i.test(title)) return { label: "Companies", icon: "company", color: "purple" };
  return { label: "Prediction market", icon: "analytics", color: "blue" };
}

export function MarketBrowser({ featured, round, query, activeId, onUse, onResetQuery, onNewRule, feedError, checkedAt, onRefresh }: { featured: Featured[] | null; round: LiveRound | null; query: string; activeId?: string; onUse: (market: PickedMarket, trigger?: TriggerKind) => void; onResetQuery: () => void; onNewRule: () => void; feedError?: string | null; checkedAt?: string | null; onRefresh: () => void }) {
  const now = useMarketClock();
  const [category, setCategory] = useState<Category>("All markets");
  const [result, setResult] = useState<{ key: string; markets: PickedMarket[]; error?: string; checkedAt?: string | null } | null>(null);
  const [retry, setRetry] = useState(0);
  const [page, setPage] = useState({ key: "", count: 8 });
  const search = query.trim() || queries[category];
  const key = `${search}:${retry}`;
  const visibleCount = page.key === key ? page.count : 8;
  useEffect(() => {
    if (search.length < 2) return;
    const controller = new AbortController();
    let busy = false;
    const refresh = async () => {
      if (busy || document.visibilityState === "hidden") return;
      busy = true;
      try {
        const res = await fetch(`/api/markets/search?q=${encodeURIComponent(search)}`, { signal: controller.signal, cache: "no-store" });
        const body = await res.json();
        if (!res.ok) throw new Error(body.error ?? "Markets unavailable. Retry your search.");
        const events: EventResult[] = Array.isArray(body) ? body : [];
        const markets = events.flatMap(e => e.markets.filter(m => m.status === "open").map(m => ({ marketId: m.marketId, title: `${e.title}: ${m.title}`, yesProb: m.yesProb, hasOdds: m.yesProb !== null, closesAt: m.closesAt ?? undefined, checkedAt: m.checkedAt })));
        const unique = [...new Map(markets.map(m => [m.marketId, m])).values()];
        if (!controller.signal.aborted) setResult({ key, markets: unique, checkedAt: res.headers.get("x-tripwire-checked-at") });
      } catch (e) { if (!controller.signal.aborted) setResult({ key, markets: [], error: e instanceof Error ? e.message : "Search unavailable." }); } finally { busy = false; }
    };
    const timer = setTimeout(() => void refresh(), 300);
    const interval = setInterval(() => void refresh(), MARKET_REFRESH_MS);
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => { clearTimeout(timer); clearInterval(interval); controller.abort(); window.removeEventListener("focus", onFocus); document.removeEventListener("visibilitychange", onFocus); };
  }, [search, key]);
  const searching = search.length >= 2;
  const loading = searching ? result?.key !== key : featured === null;
  const error = searching && result?.key === key ? result.error : !searching ? feedError : undefined;
  const candidates = searching ? result?.key === key ? result.markets : [] : [...(round ? [roundToPicked(round)] : []), ...(featured ?? []).map(featuredToPicked)];
  const markets = candidates.filter(m => currentChoice(m, now));
  const sourceCheckedAt = searching ? result?.checkedAt : checkedAt;
  return <section className="market-browser" aria-label="Prediction markets">
    <div className="market-categories" role="group" aria-label="Market categories">{categories.map(c => <button key={c} aria-pressed={category === c} onClick={() => { setCategory(c); onResetQuery(); }}>{c}</button>)}</div>
    <div className="browse-heading"><div><h1>{query.trim() ? "Search results" : category === "All markets" ? "Find your next signal" : `${category} markets`}</h1><p>{query.trim() ? `Open Jupiter markets matching “${query.trim()}”` : "Choose a prediction. Decide how your perps respond."}</p></div><button className="quiet mobile-new-rule" onClick={onNewRule}><Icon name="bolt"/>New rule</button></div>
    <div className="market-freshness"><span>{sourceCheckedAt && timeIsFresh(sourceCheckedAt, now) ? `Checked Jupiter ${new Date(sourceCheckedAt).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit",second:"2-digit"})}` : "Source check needed"}</span><button className="quiet" onClick={() => searching ? setRetry(n => n + 1) : onRefresh()}><Icon name="refresh"/>Refresh</button></div>
    {error && <div className="inline-error" role="alert">{error}<button className="quiet" onClick={() => searching ? setRetry(n => n + 1) : onRefresh()}>Retry</button></div>}
    {loading && <div className="market-loading" role="status"><p>Loading prediction markets…</p><div className="market-card-grid">{[0, 1, 2, 3].map(i => <div className="market-skeleton" key={i} aria-hidden="true" />)}</div></div>}
    {!loading && !error && markets.length === 0 && <div className="empty-state"><h3>No current markets available</h3><p>Try searching for Fed, CPI, Bitcoin, or earnings.</p></div>}
    {!loading && <div className="market-card-grid">{markets.slice(0, visibleCount).map(m => {
      const t = topic(m.title);
      const title = marketTitleParts(m.title);
      const selected = activeId === m.marketId;
      return <article key={m.marketId} className={`prediction-card ${selected ? "selected" : ""}`}>
        <h2 className="market-card-heading"><button className="market-card-main" onClick={() => { if (currentChoice(m)) onUse(m); }} aria-label={m.title} aria-pressed={selected}><span className={`market-art ${t.color}`} aria-hidden="true"><Icon name={t.icon} /></span><span className="market-card-title"><span className="market-event-title">{title.event}</span>{title.outcome && <span className="market-outcome">{title.outcome}</span>}</span><Icon name="chevron" /></button></h2>
        <div className="market-probability"><div><strong>{m.yesProb === null ? "YES / NO" : m.yesProb > 0 && m.yesProb < .01 ? "<1%" : m.yesProb < 1 && m.yesProb > .99 ? ">99%" : `${Math.round(m.yesProb * 100)}%`}</strong><span>{m.yesProb === null ? "Final result trigger" : "YES probability"}</span></div><span className="market-type">{m.shortRound ? "Short round" : t.label}</span></div>
        {m.yesProb !== null && <div className="probability-track" aria-hidden="true"><span style={{width:`${Math.max(0, Math.min(100, m.yesProb * 100))}%`}}/></div>}
        <div className="outcome-buttons"><button className="outcome-yes" onClick={() => { if (currentChoice(m)) onUse(m, "resolves_yes"); }} aria-label={`Use YES result for ${m.title}`}>If Yes <Icon name="arrow" /></button><button className="outcome-no" onClick={() => { if (currentChoice(m)) onUse(m, "resolves_no"); }} aria-label={`Use NO result for ${m.title}`}>If No <Icon name="arrow" /></button></div>
        <div className="market-card-footer">{m.closesAt && <span>Closes {new Date(m.closesAt).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span>}<button onClick={() => { if (currentChoice(m)) onUse(m); }}>{selected ? "Selected" : "Create rule"}<Icon name="arrow" /></button></div>
      </article>;
    })}</div>}
    {!loading && markets.length > visibleCount && <div className="load-more"><button className="quiet" onClick={() => setPage({ key, count: visibleCount + 8 })}>Show more markets</button><span>{Math.min(visibleCount, markets.length)} of {markets.length} markets</span></div>}
    <div className="signal-explainer"><Icon name="bolt" /><div><h2>From a market signal to your next trade.</h2><p>Choose a market, set a condition, and prepare a Phoenix order. Tripwire watches for your signal.</p></div></div>
  </section>;
}
