import { createHmac, timingSafeEqual } from "node:crypto";

const TTL_MS = 24 * 3600_000;
export const SESSION_COOKIE = "tw_session";

const mac = (payload: string, secret: string) => createHmac("sha256", secret).update(payload).digest("base64url");

/** <wallet>.<expiry ms>.<hmac>. Stateless; the cookie is httpOnly + SameSite=Strict. */
export function createSessionToken(wallet: string, now: Date, secret: string): string {
  const payload = `${wallet}.${now.getTime() + TTL_MS}`;
  return `${payload}.${mac(payload, secret)}`;
}

export function verifySessionToken(token: string | undefined, now: Date, secret: string): string | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [wallet, exp, sig] = parts;
  const expected = Buffer.from(mac(`${wallet}.${exp}`, secret));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  if (!(Number(exp) > now.getTime())) return null;
  return wallet;
}
