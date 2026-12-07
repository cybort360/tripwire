import { createRuleHandler } from "@/lib/api";
import { apiDeps, json, sessionWallet, unauthorized } from "@/lib/server";

export async function GET(req: Request) {
  const wallet = sessionWallet(req);
  if (!wallet) return unauthorized();
  return json(200, await (await apiDeps()).repo.listRules(wallet));
}

export async function POST(req: Request) {
  const wallet = sessionWallet(req);
  if (!wallet) return unauthorized();
  const body = await req.json().catch(() => ({}));
  const res = await createRuleHandler(wallet, body, (await apiDeps()));
  return json(res.status, res.body);
}
