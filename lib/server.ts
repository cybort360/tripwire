import type { ApiDeps } from "./api";
import { getRepoAsync } from "./db/client";
import { createPhoenix, type Phoenix } from "./phoenix";
import { fetchMarkets } from "./jupiter";
import { SESSION_COOKIE, verifySessionToken } from "./session";

export function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set`);
  return v;
}

export const rpcUrl = () => process.env.SOLANA_RPC_URL ?? "https://api.mainnet-beta.solana.com";
export const subaccountIndex = () => Number(process.env.PHOENIX_SUBACCOUNT_INDEX ?? 0);

export async function apiDeps(): Promise<ApiDeps> {
  const secret = sessionSecret();
  return { repo: await getRepoAsync(), fetchMarkets: (ids) => fetchMarkets(ids), now: () => new Date(), sessionSecret: secret, position: (w, s) => serverPhoenix().orderContext(w, s) };
}

let phoenix: Phoenix | undefined;
export function serverPhoenix(): Phoenix {
  return (phoenix ??= createPhoenix({ rpcUrl: rpcUrl(), botSecretKey: env("BOT_SECRET_KEY"), subaccountIndex: subaccountIndex() }));
}

export const json = (status: number, body: unknown) => Response.json(body, { status });

export function sessionSecret(): string {
  const s = env("SESSION_SECRET");
  if (s.length < 32) throw new Error("SESSION_SECRET must be at least 32 characters");
  return s;
}

/** The signed-in wallet from the httpOnly session cookie, or null. */
export function sessionWallet(req: Request): string | null {
  const cookie = req.headers.get("cookie") ?? "";
  const token = cookie.split(/;\s*/).find((c) => c.startsWith(`${SESSION_COOKIE}=`))?.slice(SESSION_COOKIE.length + 1);
  if (!token) return null;
  let decoded: string;
  try { decoded = decodeURIComponent(token); } catch { return null; }
  return verifySessionToken(decoded, new Date(), sessionSecret());
}

export const unauthorized = () => json(401, { error: "sign in with your wallet first" });
