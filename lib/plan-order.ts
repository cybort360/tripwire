import type { Action } from "./types";

export interface Limits {
  maxTotalNotionalUsdc: number;
  maxLeverage: number;
  /** Worst fill an opening order accepts, as a fraction of mark price. */
  openSlippage: number;
  /** Wider for closes: failing to get out costs more than a worse price. */
  closeSlippage: number;
}

export const DEFAULT_LIMITS: Limits = { maxTotalNotionalUsdc: 50, maxLeverage: 3, openSlippage: 0.01, closeSlippage: 0.03 };

export interface OrderContext {
  markPrice: number;
  /** Signed position size in base units: + long, - short. */
  positionBase: number;
  collateralUsdc: number;
  /** Notional of the user's open positions, before this order. */
  openNotionalUsdc: number;
  /** Smallest tradable size increment for the symbol. */
  baseStep: number;
  limits: Limits;
}

export type OrderPlan = {
  side: "buy" | "sell";
  baseUnits: number;
  reduceOnly: boolean;
  /** The order fills no worse than this; anything past it is left unfilled. */
  priceLimitUsd: number;
};

function priceLimit(side: "buy" | "sell", mark: number, slippage: number): number {
  const limit = side === "buy" ? mark * (1 + slippage) : mark * (1 - slippage);
  return Math.round(limit * 1e6) / 1e6;
}

/** Round down to a whole number of steps, without float noise (0.15000000000000002). */
function floorToStep(x: number, step: number): number {
  const lots = Math.floor(x / step + 1e-9);
  const decimals = Math.max(0, Math.ceil(-Math.log10(step)));
  return Number((lots * step).toFixed(decimals));
}

export function planOrder(a: Action, ctx: OrderContext): OrderPlan | { error: string } {
  if (a.kind === "notify") return { error: "Alerts do not place orders" };
  if (a.kind === "close" || a.kind === "reduce") {
    if (ctx.positionBase === 0) return { error: "no open position" };
    const size = Math.abs(ctx.positionBase);
    const baseUnits = a.kind === "close" ? size : floorToStep((size * a.pct) / 100, ctx.baseStep);
    if (baseUnits <= 0) return { error: "order below minimum size" };
    const side = ctx.positionBase > 0 ? "sell" : "buy";
    return { side, baseUnits, reduceOnly: true, priceLimitUsd: priceLimit(side, ctx.markPrice, ctx.limits.closeSlippage) };
  }

  const { maxTotalNotionalUsdc, maxLeverage } = ctx.limits;
  if (ctx.openNotionalUsdc + a.notionalUsdc > maxTotalNotionalUsdc) {
    return { error: `exceeds $${maxTotalNotionalUsdc} limit` };
  }
  if (ctx.openNotionalUsdc + a.notionalUsdc > ctx.collateralUsdc * maxLeverage) {
    return { error: `exceeds ${maxLeverage}x leverage` };
  }
  const baseUnits = floorToStep(a.notionalUsdc / ctx.markPrice, ctx.baseStep);
  if (baseUnits <= 0) return { error: "order below minimum size" };
  const side = a.kind === "open_long" ? "buy" : "sell";
  return { side, baseUnits, reduceOnly: false, priceLimitUsd: priceLimit(side, ctx.markPrice, ctx.limits.openSlippage) };
}
