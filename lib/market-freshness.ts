/** Receipt age, not a claim about when the provider last changed its prices. */
export const MAX_MARKET_AGE_MS = 60_000;
export const MARKET_REFRESH_MS = 20_000;
export interface MarketTiming { closesAt?: string | null; checkedAt?: string; opensAt?: string | null }
export function timeIsFresh(at: string | Date | undefined, now = Date.now()) {
  if (!at) return false;
  const time = new Date(at).getTime();
  return Number.isFinite(time) && time <= now + 5000 && now - time < MAX_MARKET_AGE_MS;
}
export function beforeMarketClose(m: MarketTiming, now = Date.now()) {
  return (!m.closesAt || new Date(m.closesAt).getTime() > now) && (!m.opensAt || new Date(m.opensAt).getTime() <= now);
}
export function currentChoice(m: MarketTiming, now = Date.now()) {
  return timeIsFresh(m.checkedAt, now) && beforeMarketClose(m, now);
}
export function snapshotIsOpen(m: { status: string; result: string | null; fetchedAt: string | Date; closesAt?: string | null; opensAt?: string | null }, now = Date.now()) {
  return !!m.closesAt && m.status === "open" && m.result === null && timeIsFresh(m.fetchedAt, now) && beforeMarketClose(m, now);
}
