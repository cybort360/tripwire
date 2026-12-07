import { getRepoAsync } from "@/lib/db/client";
import { json, sessionWallet, unauthorized } from "@/lib/server";
export async function POST(req: Request) {
  const wallet = sessionWallet(req);
  if (!wallet) return unauthorized();
  await (await getRepoAsync()).pauseAllForWallet(wallet);
  return json(200, { ok: true });
}
