import type { MarketSnapshot } from "./types";
import { MAX_MARKET_AGE_MS } from "./market-freshness";

const BASE = "https://api.jup.ag/prediction/v1";
const KEYLESS_GAP_MS = 2100;
type Raw = Record<string, unknown>;
const runtime = globalThis as typeof globalThis & { tripwireJupiterQueue?: Promise<void>; tripwireJupiterStart?: number; tripwireJupiterInflight?: Map<string, Promise<unknown>> };

function headers(): Record<string, string> {
  const key = process.env.JUP_API_KEY;
  return { "cache-control": "no-cache", ...(key ? { "x-api-key": key } : {}) };
}
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/** Space real keyless requests across routes and the embedded worker, not just inside one batch. */
async function reserveRequest() {
  if (process.env.JUP_API_KEY) return;
  const previous = runtime.tripwireJupiterQueue ?? Promise.resolve();
  const next = previous.catch(() => {}).then(async () => {
    await sleep(Math.max(0, (runtime.tripwireJupiterStart ?? 0) + KEYLESS_GAP_MS - Date.now()));
    runtime.tripwireJupiterStart = Date.now();
  });
  runtime.tripwireJupiterQueue = next;
  await next;
}
async function readSource(path: string, f: typeof fetch): Promise<unknown> {
  if (f === fetch) await reserveRequest();
  const response = await f(`${BASE}${path}`, { headers: headers(), cache: "no-store", signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`Jupiter unavailable (${response.status}). Retry shortly.`);
  const age = response.headers.get("age");
  const date = response.headers.get("date");
  if ((age !== null && (!Number.isFinite(Number(age)) || Number(age) * 1000 >= MAX_MARKET_AGE_MS)) || (date && Date.now() - Date.parse(date) >= MAX_MARKET_AGE_MS)) throw new Error("Jupiter returned an outdated response. Waiting for a fresh check.");
  return response.json();
}

async function sourceJson(path: string, f: typeof fetch): Promise<unknown> {
  if (f !== fetch) return readSource(path, f);
  const inflight = runtime.tripwireJupiterInflight ??= new Map();
  const pending = inflight.get(path);
  if (pending) return pending;
  const request = readSource(path, f).finally(() => { if (inflight.get(path) === request) inflight.delete(path); });
  inflight.set(path, request);
  return request;
}

function yesProbOf(raw: Raw): number | null {
  const p = raw.pricing as Raw | null | undefined;
  if (!p) return null;
  const valid = (x: unknown) => (typeof x === "number" || typeof x === "string" && x.trim() !== "") && Number.isFinite(Number(x)) && Number(x) >= 0 && Number(x) <= 1_000_000;
  if (!valid(p.buyYesPriceUsd) || !valid(p.sellYesPriceUsd)) return null;
  return (Number(p.buyYesPriceUsd) + Number(p.sellYesPriceUsd)) / 2 / 1_000_000;
}
function sourceTime(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  const date = typeof value === "number" || typeof value === "string" && /^\d+(\.\d+)?$/.test(value) ? new Date(Number(value) * 1000) : new Date(String(value));
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}
function sourceStatus(r: Raw, now: number) {
  const closesAt = sourceTime(r.closeTime), opensAt = sourceTime(r.openTime);
  if (r.status === "cancelled") return "cancelled" as const;
  return r.status === "open" && (r.result === null || r.result === undefined) && !!closesAt && new Date(closesAt).getTime() > now && (!opensAt || new Date(opensAt).getTime() <= now) ? "open" as const : "closed" as const;
}
export function toSnapshot(raw: unknown, fetchedAt: Date): MarketSnapshot {
  const r = (raw ?? {}) as Raw;
  return { marketId: String(r.marketId), status: sourceStatus(r, fetchedAt.getTime()), result: r.result === "yes" || r.result === "no" ? r.result : null, yesProb: yesProbOf(r), fetchedAt, ...(r.closeTime !== undefined ? { closesAt: sourceTime(r.closeTime) } : {}), ...(r.openTime !== undefined ? { opensAt: sourceTime(r.openTime) } : {}) };
}

/** Closed snapshots are retained for existing resolution rules. Failed reads are omitted. */
export async function fetchMarkets(ids: string[], f: typeof fetch = fetch): Promise<Map<string, MarketSnapshot>> {
  const out = new Map<string, MarketSnapshot>();
  for (const [index, id] of [...new Set(ids)].entries()) {
    if (f !== fetch && index > 0 && !process.env.JUP_API_KEY) await sleep(KEYLESS_GAP_MS);
    try {
      const body = await sourceJson(`/markets/${encodeURIComponent(id)}`, f) as Raw;
      if (!body || typeof body !== "object" || body.marketId !== id || typeof body.status !== "string") continue;
      out.set(id, toSnapshot(body, new Date()));
    } catch { /* Missing or failed reads never become a fresh snapshot. */ }
  }
  return out;
}
export interface EventMarket {
  marketId: string; title: string; yesProb: number | null; status: string;
  result?: string | null; closesAt?: string | null; opensAt?: string | null; checkedAt?: string;
}
export interface EventSummary { eventId: string; title: string; markets: EventMarket[] }
function currentEvents(body: unknown, now = Date.now()): EventSummary[] {
  if (!body || typeof body !== "object" || !Array.isArray((body as Raw).data)) throw new Error("Jupiter market response is invalid.");
  return ((body as { data: Raw[] }).data).filter(e => e.isActive !== false).map(e => ({
    eventId: String(e.eventId), title: String((e.metadata as Raw | undefined)?.title ?? ""),
    markets: (Array.isArray(e.markets) ? e.markets as Raw[] : []).filter(m => {
      const close = sourceTime(m.closeTime);
      return typeof m.marketId === "string" && sourceStatus(m, now) === "open" && (m.result === null || m.result === undefined) && close !== null && new Date(close).getTime() > now;
    }).map(m => ({ marketId: String(m.marketId), title: String(m.title ?? ""), status: "open", result: null, yesProb: yesProbOf(m), closesAt: sourceTime(m.closeTime), opensAt: sourceTime(m.openTime), checkedAt: new Date(now).toISOString() })),
  })).filter(e => e.markets.length > 0);
}
export async function searchEvents(q: string, f: typeof fetch = fetch): Promise<EventSummary[]> {
  return currentEvents(await sourceJson(`/events/search?query=${encodeURIComponent(q)}&includeMarkets=true&limit=10`, f));
}
export interface LiveRound { marketId: string; title: string; closesAt: Date; checkedAt: string }
export async function liveForecastMarkets(f: typeof fetch = fetch): Promise<LiveRound[]> {
  const events = currentEvents(await sourceJson("/events?provider=bisonfi&filter=live&tag=5m&category=crypto&includeMarkets=true&start=0&end=4", f));
  return events.flatMap(e => e.markets.map(m => ({ marketId: m.marketId, title: `${e.title} · ${m.title}`, closesAt: new Date(m.closesAt!), checkedAt: m.checkedAt! })));
}
