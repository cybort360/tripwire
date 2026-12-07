import bs58 from "bs58";
import nacl from "tweetnacl";

const MAX_SKEW_MINUTES = 2;
/** Ed25519 group order. A canonical signature has S < L. */
const L = 2n ** 252n + 27742317777372353535851937790883648493n;

function isCanonical(sig: Uint8Array): boolean {
  if (sig.length !== 64) return false;
  let S = 0n;
  for (let i = 63; i >= 32; i--) S = (S << 8n) | BigInt(sig[i]);
  return S < L;
}

const minuteOf = (d: Date) => Math.floor(d.getTime() / 60_000);

/** The message a wallet signs to prove it owns the request: tripwire:<wallet>:<unix-minute>. */
export function authMessage(wallet: string, at: Date): string {
  return `tripwire:${wallet}:${minuteOf(at)}`;
}

/** Returns the wallet if the signature is valid and recent, otherwise null. */
export function verifyWalletAuth(body: { wallet?: unknown; message?: unknown; signature?: unknown }, now: Date): string | null {
  const { wallet, message, signature } = body;
  if (typeof wallet !== "string" || typeof message !== "string" || typeof signature !== "string") return null;
  const parts = message.split(":");
  if (parts.length !== 3 || parts[0] !== "tripwire" || parts[1] !== wallet) return null;
  const minute = Number(parts[2]);
  if (!Number.isInteger(minute) || Math.abs(minute - minuteOf(now)) > MAX_SKEW_MINUTES) return null;
  try {
    const sig = bs58.decode(signature);
    if (!isCanonical(sig)) return null;
    const ok = nacl.sign.detached.verify(new TextEncoder().encode(message), sig, bs58.decode(wallet));
    return ok ? wallet : null;
  } catch {
    return null;
  }
}
