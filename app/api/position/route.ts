import { positionHandler } from "@/lib/api";
import { apiDeps, json, sessionWallet, subaccountIndex, unauthorized } from "@/lib/server";

export async function GET(req: Request) {
  const wallet = sessionWallet(req);
  if (!wallet) return unauthorized();
  const res = await positionHandler(wallet, new URL(req.url).searchParams.get("symbol") ?? "SOL", await apiDeps());
  return json(res.status, res.status === 200 ? { ...(res.body as object), subaccountIndex: subaccountIndex() } : res.body);
}
