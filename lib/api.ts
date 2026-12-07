import { snapshotIsOpen, timeIsFresh } from "./market-freshness";
import { parseExpiry } from "./limits";
import { verifyWalletAuth } from "./auth";
import { createSessionToken } from "./session";
import type { Repo } from "./db/rules";
import type { fetchMarkets } from "./jupiter";
import { type OrderContext } from "./plan-order";
import { parseAction, parseTrigger, type Action } from "./types";

export interface ApiDeps {
  repo: Repo;
  fetchMarkets: (ids: string[]) => ReturnType<typeof fetchMarkets>;
  now: () => Date;
  sessionSecret: string;
  /** The user's Phoenix position and account context for a symbol (Phoenix.orderContext). */
  position: (wallet: string, symbol: string) => Promise<Omit<OrderContext, "limits">>;
}

export type ApiResult = { status: number; body: unknown };

const err = (status: number, error: string): ApiResult => ({ status, body: { error } });
const SYMBOL = /^[A-Za-z0-9]{1,12}$/;

type Signed = { wallet?: unknown; message?: unknown; signature?: unknown };

/** Sign-in: a fresh, single-use wallet signature buys a 24h session token. */
export async function loginHandler(body: Signed, d: ApiDeps): Promise<ApiResult & { token?: string }> {
  const wallet = verifyWalletAuth(body, d.now());
  if (!wallet) return err(401, "wallet signature invalid or expired");
  // Keyed on what was signed, not the signature bytes, so a re-encoded signature can't be replayed.
  if (!(await d.repo.consumeSignature(`${wallet}:${String(body.message)}`))) return err(401, "this sign-in was already used; sign in again");
  await d.repo.ensureUser(wallet);
  return { status: 200, body: { wallet }, token: createSessionToken(wallet, d.now(), d.sessionSecret) };
}

/** wallet comes from the verified session, never from the body. */
export async function createRuleHandler(wallet: string, body: { rule?: unknown }, d: ApiDeps): Promise<ApiResult> {
  const r = (body.rule ?? {}) as Record<string, unknown>;
  let trigger, action, expiresAt;
  try {
    expiresAt = parseExpiry(r.expiresAt, d.now());
    trigger = parseTrigger(r.trigger);
    action = parseAction(r.action);
  } catch (e) {
    return err(400, (e as Error).message);
  }
  if (typeof r.marketId !== "string" || !r.marketId) return err(400, "marketId is required");
  if (typeof r.symbol !== "string" || !SYMBOL.test(r.symbol)) return err(400, "symbol must be a Phoenix market symbol like SOL");
  const marketTitle = typeof r.marketTitle === "string" ? r.marketTitle.slice(0, 200) : r.marketId;

  const market = (await d.fetchMarkets([r.marketId])).get(r.marketId);
  if (!market) return err(400, "market not found");
  if (!timeIsFresh(market.fetchedAt, d.now().getTime())) return err(503, "Current market verification is unavailable. Recheck before saving.");
  if (!snapshotIsOpen(market, d.now().getTime())) return err(400, "market already closed");
  if ((trigger.kind === "odds_above" || trigger.kind === "odds_below") && market.yesProb === null) {
    return err(400, "this market has no odds; use a resolves YES/NO trigger");
  }

  const mode = r.mode ?? "live";
  if (mode !== "live" && mode !== "practice" && mode !== "alert") return err(400, "Unknown rule mode");
  if ((mode === "alert") !== (action.kind === "notify")) return err(400, "Alert rules require a notification action. Trading rules require an order action.");
  const symbol = r.symbol.toUpperCase();
  const refused = mode === "live" ? await positionProblem(wallet, symbol, action, d) : null;
  if (refused) return err(400, refused);

  await d.repo.ensureUser(wallet);
  const rule = await d.repo.createRule({ ownerWallet: wallet, marketId: r.marketId, marketTitle, trigger, symbol, action, mode, expiresAt });
  return { status: 201, body: rule };
}

export async function patchRuleHandler(wallet: string, id: string, body: { status?: unknown }, d: ApiDeps): Promise<ApiResult> {  if (body.status !== "armed" && body.status !== "paused") return err(400, "status must be armed or paused");

  const rule = await d.repo.getRule(id).catch(() => undefined);
  if (!rule) return err(404, "rule not found");
  if (rule.ownerWallet !== wallet) return err(403, "not your rule");

  if (body.status === "armed" && rule.expiresAt && new Date(rule.expiresAt).getTime() <= d.now().getTime()) return err(400, "This rule has expired. Create a new rule.");
  if (body.status === "armed") {
    const market = (await d.fetchMarkets([rule.marketId])).get(rule.marketId);
    if (!market || !timeIsFresh(market.fetchedAt, d.now().getTime())) return err(503, "Current market verification is unavailable. Please retry.");
    if (!snapshotIsOpen(market, d.now().getTime())) return err(400, "This market is no longer open. Choose a current market.");
  }
  await d.repo.setStatus(id, body.status);
  return { status: 200, body: await d.repo.getRule(id) };
}

/**
 * Catch rules that would certainly fail when they fire. If Phoenix can't be read, let the rule
 * through: the same checks run again at fire time, and a Phoenix outage shouldn't block arming.
 */
async function positionProblem(wallet: string, symbol: string, action: Action, d: ApiDeps): Promise<string | null> {
  let ctx;
  try {
    ctx = await d.position(wallet, symbol);
  } catch {
    return null;
  }
  if (action.kind === "close" || action.kind === "reduce") {
    return ctx.positionBase === 0 ? `You have no ${symbol} position on Phoenix to ${action.kind === "close" ? "close" : "cut"}.` : null;
  }
  if (action.kind === "notify") return null;
  const cap = (await d.repo.getLimits(wallet)).maxTotalNotionalUsdc;
  const total = Math.round(ctx.openNotionalUsdc + action.notionalUsdc);
  return total > cap ? `That would put $${total} in open positions. Tripwire's cap is $${cap}.` : null;
}

/** GET /api/position?symbol= for the signed-in wallet: what the rule builder shows beside the sentence. */
export async function positionHandler(wallet: string, rawSymbol: string, d: ApiDeps): Promise<ApiResult> {
  if (!SYMBOL.test(rawSymbol)) return err(400, "symbol must be a Phoenix market symbol like SOL");
  const symbol = rawSymbol.toUpperCase();
  try {
    const ctx = await d.position(wallet, symbol);
    return {
      status: 200,
      body: {
        symbol,
        positionBase: ctx.positionBase,
        markPrice: ctx.markPrice,
        notionalUsdc: Math.round(Math.abs(ctx.positionBase) * ctx.markPrice * 100) / 100,
        openNotionalUsdc: ctx.openNotionalUsdc,
        collateralUsdc: ctx.collateralUsdc,
      },
    };
  } catch {
    return err(502, "Couldn't read your Phoenix account right now.");
  }
}
