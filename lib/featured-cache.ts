import { loadFeatured, type FeaturedMarket } from "./featured";
import { beforeMarketClose, timeIsFresh, MARKET_REFRESH_MS } from "./market-freshness";
export interface FeaturedCache { get(): Promise<FeaturedMarket[]>; warm(): Promise<void>; checkedAt(): string | null }

/** Expired entries must be refreshed before serving. Failures never extend their lifetime. */
export function createFeaturedCache(opts: { load: () => Promise<FeaturedMarket[]>; ttlMs: number; now?: () => number }): FeaturedCache {
  const now = opts.now ?? Date.now;
  let value: { at: number; markets: FeaturedMarket[] } | null = null;
  let inflight: Promise<void> | null = null;
  let failed = false;
  const current = () => value;
  function refresh() {
    return inflight ??= opts.load().then(markets => { value = { at: now(), markets }; failed = false; }).catch(() => { failed = true; }).finally(() => { inflight = null; });
  }
  return {
    async get() {
      if (!value || now() - value.at >= opts.ttlMs) await refresh();
      const latest = current();
      if (failed || !latest || now() - latest.at >= opts.ttlMs) throw new Error("Current Jupiter markets are unavailable. Please retry.");
      return latest.markets.filter(m => beforeMarketClose(m, now()) && (!m.checkedAt || timeIsFresh(m.checkedAt, now())));
    },
    warm: refresh,
    checkedAt: () => value ? new Date(value.at).toISOString() : null,
  };
}
const runtime = globalThis as typeof globalThis & { tripwireCurrentFeatured?: FeaturedCache };
export function featuredCache(): FeaturedCache {
  return runtime.tripwireCurrentFeatured ??= createFeaturedCache({ load: loadFeatured, ttlMs: MARKET_REFRESH_MS });
}
