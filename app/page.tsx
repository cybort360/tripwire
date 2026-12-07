"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AlertInbox } from "@/components/AlertInbox";
import { BrandLogo } from "@/components/BrandLogo";
import { FireLog, type FireRow } from "@/components/FireLog";
import { Icon } from "@/components/Icon";
import { featuredToPicked, type Featured, type LiveRound } from "@/components/LiveMarkets";
import { DEFAULT_LIMITS, type Limits } from "@/lib/plan-order";
import { PersonalLimits } from "@/components/PersonalLimits";
import { MonitorStatus } from "@/components/MonitorStatus";
import { MarketBrowser } from "@/components/MarketBrowser";
import type { PickedMarket } from "@/components/MarketPicker";
import type { DelegationState } from "@/components/Permission";
import { PhoenixSetup } from "@/components/PhoenixSetup";
import { WalletControls } from "@/components/WalletControls";
import { WalletPicker } from "@/components/WalletPicker";
import { BLANK_DRAFT, RuleBuilder, type Draft, type TriggerKind } from "@/components/RuleBuilder";
import { RuleTicket } from "@/components/RuleTicket";
import { ModeTabs } from "@/components/ModeTabs";
import { Wires } from "@/components/Wires";
import { WalletProvider, useWallet } from "@/lib/client/wallet";
import { MARKET_REFRESH_MS } from "@/lib/market-freshness";
import type { Rule, RuleMode } from "@/lib/types";

interface Account {
  collateralUsdc: number;
  openNotionalUsdc: number;
  positionBase: number;
  markPrice: number;
  symbol: string;
  subaccountIndex: number;
}
const money = (n: number) => Number.isFinite(n) ? n.toLocaleString(undefined, { style: "currency", currency: "USD", minimumFractionDigits: 2 }) : "Unavailable";


function Workspace({ ticketOpen, setTicketOpen }: { ticketOpen: boolean; setTicketOpen: (open: boolean) => void }) {
  const { address } = useWallet();
  const [limits, setLimits] = useState<Limits>(DEFAULT_LIMITS);
  const [mode, setMode] = useState<RuleMode>("practice");
  const [signedIn, setSignedIn] = useState(false);
  const [delegation, setDelegation] = useState<DelegationState | null>(null);
  const [rules, setRules] = useState<Rule[]>([]);
  const [fires, setFires] = useState<FireRow[]>([]);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "error">("loading");
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [tab, setTab] = useState<"markets" | "rules" | "log">("markets");
  const [query, setQuery] = useState("");
  const [symbol, setSymbol] = useState("SOL");
  const [accountRefresh, setAccountRefresh] = useState(0);
  const [accountOf, setAccountOf] = useState<{ mode: RuleMode; symbol: string; account: Account | null } | null>(null);
  const [draft, setDraft] = useState<{ n: number; d: Draft }>({ n: 0, d: BLANK_DRAFT });
  const [featured, setFeatured] = useState<Featured[] | null>(null);
  const [round, setRound] = useState<LiveRound | null>(null);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [feedCheckedAt, setFeedCheckedAt] = useState<string | null>(null);
  const feedLoading = useRef(false);
  const initialMarketChosen = useRef(false);
  const touched = useRef(false);
  const delegationRequest = useRef(0);
  const account = signedIn && accountOf?.mode === mode && accountOf?.symbol === symbol ? accountOf.account : null;

  const loadDelegation = useCallback(async (): Promise<DelegationState | null> => {
    if (!address) return null;
    const request = ++delegationRequest.current;
    try {
      const res = await fetch(`/api/delegation?wallet=${encodeURIComponent(address)}`, { cache: "no-store" });
      const body = await res.json();
      const next: DelegationState = { delegated: res.ok && body.delegated === true, bot: body.bot ?? "", hasPhoenixAccount: body.hasPhoenixAccount ?? null, subaccountIndex: body.subaccountIndex, ...(res.ok ? {} : { error: body.error ?? "Phoenix account check unavailable. Retry." }) };
      if (request === delegationRequest.current) setDelegation(next);
      return next;
    } catch {
      const next: DelegationState = { delegated: false, bot: "", hasPhoenixAccount: null, error: "Trading permission unavailable. Retry the account check." };
      if (request === delegationRequest.current) setDelegation(next); return next;
    }
  }, [address]);
  const refreshSetup = useCallback(async () => { setAccountRefresh(n => n + 1); return loadDelegation(); }, [loadDelegation]);
  const loadRules = useCallback(async () => {
    try {
      const [r, f] = await Promise.all([fetch("/api/rules"), fetch("/api/fires")]);
      if (r.status === 401 || f.status === 401) { setSignedIn(false); return; }
      if (!r.ok || !f.ok) throw new Error("Unable to refresh rules");
      const [nextRules, nextFires] = await Promise.all([r.json(), f.json()]);
      if (!Array.isArray(nextRules) || !Array.isArray(nextFires)) throw new Error("Invalid response");
      setRules(nextRules); setFires(nextFires); setLoadState("ready"); setUpdatedAt(new Date());
    } catch { setLoadState("error"); }
  }, []);
  useEffect(() => {
    if (!address) return;
    let cancelled = false;
    fetch("/api/session").then(async r => {
      const session = r.ok ? await r.json() : null;
      if (!cancelled) setSignedIn(session?.wallet === address);
    }).catch(() => {});
    const timer = setTimeout(() => void loadDelegation(), 0);
    const refresh = () => { if (document.visibilityState === "visible") void loadDelegation(); };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => { cancelled = true; clearTimeout(timer); window.removeEventListener("focus", refresh); document.removeEventListener("visibilitychange", refresh); };
  }, [address, loadDelegation]);
  useEffect(() => {
    if (!signedIn) return;
    let cancelled = false;
    fetch("/api/settings").then(async res => { if (res.ok) { const body = await res.json(); if (!cancelled) setLimits(body); } }).catch(() => {});
    return () => { cancelled = true; };
  }, [signedIn]);
  useEffect(() => {
    if (!signedIn) return;
    const first = setTimeout(() => void loadRules(), 0);
    const timer = setInterval(() => void loadRules(), 10_000);
    return () => { clearTimeout(first); clearInterval(timer); };
  }, [signedIn, loadRules]);
  useEffect(() => {
    if (!signedIn || !symbol || mode === "alert") return;
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch(`/api/${mode === "practice" ? "practice" : "position"}?symbol=${encodeURIComponent(symbol)}`);
        const body = res.ok ? await res.json() : null;
        if (!cancelled) setAccountOf({ mode, symbol, account: body });
      } catch { if (!cancelled) setAccountOf({ mode, symbol, account: null }); }
    }
    const first = setTimeout(() => void load(), 250);
    const timer = setInterval(() => void load(), 15_000);
    return () => { cancelled = true; clearTimeout(first); clearInterval(timer); };
  }, [signedIn, symbol, accountRefresh, mode]);
  const refreshDiscovery = useCallback(async () => {
    if (feedLoading.current) return;
    feedLoading.current = true;
    try {
      const [featuredResult, liveResult] = await Promise.allSettled([
        fetch("/api/markets/featured", { cache: "no-store" }).then(async res => { if (!res.ok) throw new Error(); const markets = await res.json(); if (!Array.isArray(markets)) throw new Error(); return { markets: markets as Featured[], checkedAt: res.headers.get("x-tripwire-checked-at") }; }),
        fetch("/api/markets/live", { cache: "no-store" }).then(async res => { if (!res.ok) throw new Error(); const markets = await res.json(); if (!Array.isArray(markets)) throw new Error(); return markets as LiveRound[]; }),
      ]);
      if (featuredResult.status === "fulfilled") {
        const { markets, checkedAt } = featuredResult.value;
        setFeatured(markets); setFeedCheckedAt(checkedAt); setFeedError(null);
        if (markets[0] && !touched.current && !initialMarketChosen.current) {
          initialMarketChosen.current = true;
          setDraft({ n: 1, d: draftFor(featuredToPicked(markets[0])) });
        }
      } else { setFeatured([]); setFeedCheckedAt(null); setFeedError("Current Jupiter markets unavailable. Please retry."); }
      setRound(liveResult.status === "fulfilled" ? liveResult.value.find(m => m.title.endsWith("Up")) ?? liveResult.value[0] ?? null : null);
    } finally { feedLoading.current = false; }
  }, []);
  useEffect(() => {
    const first = setTimeout(() => void refreshDiscovery(), 0);
    const refresh = () => { if (document.visibilityState === "visible") void refreshDiscovery(); };
    const timer = setInterval(refresh, MARKET_REFRESH_MS);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => { clearTimeout(first); clearInterval(timer); window.removeEventListener("focus", refresh); document.removeEventListener("visibilitychange", refresh); };
  }, [refreshDiscovery]);
  const active = rules.filter(r => r.status === "armed" || r.status === "firing" || r.status === "unconfirmed").length;
  function chooseMarket(market: PickedMarket, trigger?: TriggerKind) {
    touched.current = true;
    setDraft(x => ({ n: x.n + 1, d: { ...draftFor(market), ...(trigger ? { trigger } : {}) } }));
    setTicketOpen(true);
  }
  return <main className="shell">
    <header className="topbar"><Link className="brand" href="/" aria-label="Tripwire home"><BrandLogo /></Link>
      <div className="global-search"><Icon name="search" /><label className="sr-only" htmlFor="global-market-search">Search prediction markets</label><input id="global-market-search" type="search" placeholder="Search markets, events, and outcomes" value={query} onChange={e => { setQuery(e.target.value); setTab("markets"); }} /><span aria-hidden="true">Jupiter</span></div>
      <div className="topbar-actions">{signedIn && <AlertInbox onOpen={() => { setTab("log"); void loadRules(); }}/>}<WalletControls signedIn={signedIn} onSignedIn={() => setSignedIn(true)} /></div>
    </header>
    <div className="navigation-bar"><nav aria-label="Main navigation">{(["markets", "rules", "log"] as const).map(value => <button key={value} aria-current={tab === value ? "page" : undefined} onClick={() => setTab(value)}>{value === "markets" ? "Markets" : value === "rules" ? "My rules" : "Activity"}{value === "rules" && signedIn && <span>{active}</span>}</button>)}</nav><MonitorStatus/></div>
    {address && mode !== "alert" && <div className="connected-account"><div className="account-overview"><span>{mode === "practice" ? "Virtual equity" : "Collateral"} <strong>{account ? money(account.collateralUsdc) : "Unavailable"}</strong></span><span>Exposure <strong>{account ? money(account.openNotionalUsdc) : "Unavailable"} <small>/ ${limits.maxTotalNotionalUsdc}</small></strong></span><span>{symbol} position <strong>{account ? account.positionBase.toLocaleString(undefined, {maximumFractionDigits:6}) : "Unavailable"}</strong></span></div>{mode === "live" && <button className="quiet setup-jump" onClick={() => setTicketOpen(true)}>{delegation?.delegated ? "Phoenix connected" : "Finish Phoenix setup"}<Icon name="arrow"/></button>}</div>}
    <div className="workspace-grid">
      <div className="market-workspace">
        {tab === "markets" ? <MarketBrowser feedError={feedError} checkedAt={feedCheckedAt} onRefresh={() => void refreshDiscovery()} onNewRule={() => setTicketOpen(true)} featured={featured} round={round} query={query} activeId={draft.d.market?.marketId} onUse={chooseMarket} onResetQuery={() => setQuery("")} /> : <section className="portfolio-view" aria-label={tab === "rules" ? "Your rules" : "Execution history"}><div className="portfolio-heading"><div><h1>{tab === "rules" ? "My rules" : "Activity"}</h1><p>{tab === "rules" ? "Your conditions. Your orders. One place to follow every rule." : "Market snapshots and transaction outcomes for your rules."}</p></div>{signedIn && updatedAt && <span>Updated {updatedAt.toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})}</span>}</div>
          {!signedIn ? <div className="welcome-state"><span className="welcome-symbol"><Icon name="wallet" /></span><h2>{tab === "rules" ? "Your rules belong here." : "Follow every execution."}</h2><p>Connect your wallet and sign in to view your {tab === "rules" ? "rules and their current conditions" : "market snapshots, transactions, and execution outcomes"}.</p><p className="welcome-footnote"><Icon name="shield"/>Trading permission excludes withdrawals.</p></div> : <>
            {loadState === "error" && <div className="inline-error" role="alert">Workspace refresh failed. Displayed records might be outdated.<button className="quiet" onClick={() => void loadRules()}>Retry</button></div>}
            {loadState === "loading" ? <div className="loading-state" role="status">Loading your workspace…</div> : tab === "rules" ? <Wires limits={limits} rules={rules} onChange={loadRules}/> : <FireLog fires={fires}/>}
          </>}
        </section>}
        <footer className="market-footer"><span>Prediction data from Jupiter. Orders on Phoenix.</span><a href="https://phoenix.trade" target="_blank" rel="noreferrer">Open Phoenix<Icon name="external"/></a></footer>
      </div>
      <RuleTicket open={ticketOpen} onDismiss={() => setTicketOpen(false)}>
        <ModeTabs value={mode} onChange={setMode}/>
        <div id="mode-content" role="tabpanel" aria-labelledby={`mode-${mode}`} onChangeCapture={() => { touched.current = true; }} onPointerDownCapture={() => { touched.current = true; }}>
        <p className="mode-description">{mode === "practice" ? "$1,000 virtual starting balance. No deposit required." : mode === "alert" ? "One in-app alert when your condition matches. No trade." : "Trade on Phoenix with real funds."}</p>
        {mode === "live" && <PhoenixSetup signedIn={signedIn} onSignedIn={() => setSignedIn(true)} state={delegation} onRefresh={refreshSetup} collateral={account?.collateralUsdc ?? null}/>}
        {!signedIn && mode !== "live" && <div className="ticket-sign-in"><WalletControls signedIn={signedIn} onSignedIn={() => setSignedIn(true)}/></div>}
        <RuleBuilder advancedContent={signedIn && mode !== "alert" ? <PersonalLimits limits={limits} onSaved={setLimits}/> : undefined} limits={limits} key={`${draft.n}:${mode}`} mode={mode} initial={draft.d} canArm={signedIn && (mode !== "live" || (!!delegation?.delegated && !delegation.error))} signedIn={signedIn} onArmed={() => { setTicketOpen(false); setTab("rules"); void loadRules(); }} onSymbolChange={setSymbol}/>
        <div className="ticket-footer"><Icon name="shield"/><p>{mode === "practice" ? "Simulated fills exclude fees, funding, and liquidation." : mode === "alert" ? "Alerts are saved in your in-app inbox." : `$${limits.maxTotalNotionalUsdc} exposure cap · ${limits.maxLeverage}× maximum leverage`}</p></div>
        </div>
      </RuleTicket>
    </div>
  </main>;
}

function draftFor(m: PickedMarket): Draft {
  return { ...BLANK_DRAFT, market: m, trigger: m.hasOdds ? "odds_above" : "resolves_yes", pct: m.yesProb === null ? 60 : Math.min(99, Math.round(m.yesProb * 100) + 10) };
}
function ConnectedWorkspace() {
  const { address, sessionVersion } = useWallet();
  const [ticketOpen, setTicketOpen] = useState(false);
  return <Workspace ticketOpen={ticketOpen} setTicketOpen={setTicketOpen} key={`${address ?? "disconnected"}:${sessionVersion}`} />;
}
export default function Page() {
  return <WalletProvider><ConnectedWorkspace /><WalletPicker /></WalletProvider>;
}
