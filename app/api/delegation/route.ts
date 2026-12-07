import { isAddress } from "@solana/kit";
import { botAddress, buildDelegationTx } from "@/lib/delegation";
import { delegationStatus } from "@/lib/delegation-status";
import { env, json, rpcUrl, serverPhoenix, subaccountIndex } from "@/lib/server";

export async function GET(req: Request) {
  const wallet = new URL(req.url).searchParams.get("wallet");
  if (!wallet || !isAddress(wallet)) return json(400, { error: "A valid Solana wallet address is required." });
  const result = await delegationStatus(wallet, {
    bot: () => botAddress(env("BOT_SECRET_KEY")),
    check: w => serverPhoenix().isDelegatedToBot(w),
    subaccountIndex: subaccountIndex(),
  });
  return json(result.status, result.body);
}

/** Build an unsigned transaction. The connected wallet must still authorize and sign. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({})) as { wallet?: string; action?: string };
  if (typeof body.wallet !== "string" || !isAddress(body.wallet) || (body.action !== "delegate" && body.action !== "revoke")) return json(400, { error: "A valid wallet and permission action are required." });
  try {
    const newPositionAuthority = body.action === "delegate" ? await botAddress(env("BOT_SECRET_KEY")) : body.wallet;
    const tx = await buildDelegationTx({ rpcUrl: rpcUrl(), wallet: body.wallet, newPositionAuthority, subaccountIndex: subaccountIndex() });
    return json(200, { tx });
  } catch {
    return json(502, { error: "Unable to prepare the Phoenix permission transaction. Recheck your Phoenix account and retry." });
  }
}
