import { planOrder, type Limits, type OrderContext, type OrderPlan } from "./plan-order";
import type { Action } from "./types";

export interface PracticePosition { base: number; entryPrice: number }
export interface PracticeAccount { balance: number; positions: Record<string, PracticePosition> }
export interface Quote { price: number; baseStep: number }
export interface PracticeFill { symbol: string; side: "buy" | "sell"; baseUnits: number; price: number; realizedPnl: number }
export const newPracticeAccount = (): PracticeAccount => ({ balance: 1000, positions: {} });

export function practiceContext(account: PracticeAccount, symbol: string, quotes: Record<string, Quote>): Omit<OrderContext, "limits"> {
  const quote = quotes[symbol];
  if (!quote || !Number.isFinite(quote.price) || quote.price <= 0 || quote.baseStep <= 0) throw new Error("Live price unavailable. Practice order skipped.");
  let unrealized = 0, exposure = 0;
  for (const [s, p] of Object.entries(account.positions)) {
    const q = quotes[s];
    if (!q || !Number.isFinite(q.price) || q.price <= 0) throw new Error(`Live price unavailable for ${s}.`);
    unrealized += p.base * (q.price - p.entryPrice);
    exposure += Math.abs(p.base * q.price);
  }
  return { markPrice: quote.price, baseStep: quote.baseStep, positionBase: account.positions[symbol]?.base ?? 0, collateralUsdc: account.balance + unrealized, openNotionalUsdc: exposure };
}

export function applyPracticeFill(account: PracticeAccount, symbol: string, plan: OrderPlan, price: number): { account: PracticeAccount; fill: PracticeFill } {
  if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(plan.baseUnits) || plan.baseUnits <= 0) throw new Error("Invalid simulated fill.");
  const old = account.positions[symbol] ?? { base: 0, entryPrice: price };
  const delta = plan.baseUnits * (plan.side === "buy" ? 1 : -1);
  if (plan.reduceOnly && (old.base === 0 || Math.sign(old.base) === Math.sign(delta) || Math.abs(delta) > Math.abs(old.base) + 1e-9)) throw new Error("Reduce-only order exceeds the virtual position.");
  if ((plan.side === "buy" && price > plan.priceLimitUsd) || (plan.side === "sell" && price < plan.priceLimitUsd)) throw new Error("Price moved beyond the simulated order limit.");
  const closing = Math.sign(delta) !== Math.sign(old.base) ? Math.min(Math.abs(delta), Math.abs(old.base)) : 0;
  const realizedPnl = closing * (price - old.entryPrice) * Math.sign(old.base);
  const base = old.base + delta;
  const entryPrice = !old.base || Math.sign(base) !== Math.sign(old.base) ? price : closing ? old.entryPrice : (Math.abs(old.base) * old.entryPrice + Math.abs(delta) * price) / Math.abs(base);
  const positions = { ...account.positions };
  if (Math.abs(base) < 1e-10) delete positions[symbol]; else positions[symbol] = { base, entryPrice };
  return { account: { balance: account.balance + realizedPnl, positions }, fill: { symbol, side: plan.side, baseUnits: plan.baseUnits, price, realizedPnl } };
}

export function simulateOrder(account: PracticeAccount, symbol: string, action: Action, quotes: Record<string, Quote>, limits: Limits) {
  const ctx = practiceContext(account, symbol, quotes);
  const plan = planOrder(action, { ...ctx, limits });
  if ("error" in plan) throw new Error(plan.error);
  return applyPracticeFill(account, symbol, plan, ctx.markPrice);
}

export async function phoenixQuote(symbol: string): Promise<Quote> {
  const root = "https://perp-api.phoenix.trade/v1";
  const [price, market] = await Promise.all([
    fetch(`${root}/market/${encodeURIComponent(symbol)}/mark-price`, { cache: "no-store", signal: AbortSignal.timeout(10_000) }),
    fetch(`${root}/view/exchange/market/${encodeURIComponent(symbol)}`, { signal: AbortSignal.timeout(10_000) }),
  ]);
  if (!price.ok || !market.ok) throw new Error(`Phoenix price unavailable for ${symbol}.`);
  const p = await price.json(), m = await market.json();
  const value = p.markPrice?.price ?? p.markPrice?.value ?? p.markPrice;
  const q = { price: Number(value), baseStep: 10 ** -Number(m.baseLotsDecimals) };
  if (!Number.isFinite(q.price) || q.price <= 0 || !Number.isFinite(q.baseStep) || q.baseStep <= 0) throw new Error(`Invalid Phoenix price for ${symbol}.`);
  return q;
}
