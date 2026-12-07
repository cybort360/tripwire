import { beforeMarketClose } from "./market-freshness";
import { searchEvents, type EventSummary } from "./jupiter";

export interface FeaturedMarket {
  marketId: string;
  title: string;
  yesProb: number;
  closesAt?: string | null;
  checkedAt?: string;
}

/** Odds this close to 0 or 100 make dull examples: nothing to trip. */
const MIN = 0.05;
const MAX = 0.95;

/** One market per event: the open one whose odds sit closest to 50%. */
export function pickFeatured(events: EventSummary[], n: number): FeaturedMarket[] {
  const seen = new Set<string>();
  const out: FeaturedMarket[] = [];
  for (const e of events) {
    if (out.length >= n || seen.has(e.eventId)) continue;
    seen.add(e.eventId);
    const best = e.markets
      .filter((m): m is typeof m & { yesProb: number } => m.status === "open" && !m.result && beforeMarketClose(m) && m.yesProb !== null && m.yesProb >= MIN && m.yesProb <= MAX)
      .sort((a, b) => Math.abs(a.yesProb - 0.5) - Math.abs(b.yesProb - 0.5))[0];
    if (best) out.push({ marketId: best.marketId, title: `${e.title}: ${best.title}`, yesProb: best.yesProb, ...(best.closesAt ? { closesAt: best.closesAt } : {}), ...(best.checkedAt ? { checkedAt: best.checkedAt } : {}) });
  }
  return out;
}

const QUERIES = ["CPI", "Fed", "Nvidia", "recession"];
/** Keyless Jupiter allows 0.5 req/s. */
const KEYLESS_GAP_MS = 2100;

/** One uncertain market per topic, so the list shows a spread rather than five CPI strikes. A failed search is skipped. */
export async function loadFeatured(search: (q: string) => Promise<EventSummary[]> = searchEvents): Promise<FeaturedMarket[]> {
  const gap = process.env.JUP_API_KEY ? 0 : KEYLESS_GAP_MS;
  const out: FeaturedMarket[] = [];
  let succeeded = 0;
  for (const [i, q] of QUERIES.entries()) {
    if (i > 0 && gap) await new Promise((r) => setTimeout(r, gap));
    try {
      const events = await search(q);
      succeeded++;
      out.push(...pickFeatured(events, 1).filter((m) => !out.some((o) => o.marketId === m.marketId)));
    } catch {
      // One topic failure does not label the old topic list as current.
    }
  }
  if (!succeeded) throw new Error("Current Jupiter markets are unavailable.");
  return out;
}
