import { patchRuleHandler } from "@/lib/api";
import { apiDeps, json, sessionWallet, unauthorized } from "@/lib/server";

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const wallet = sessionWallet(req);
  if (!wallet) return unauthorized();
  const { id } = await ctx.params;
  const body = await req.json().catch(() => ({}));
  const res = await patchRuleHandler(wallet, id, body, (await apiDeps()));
  return json(res.status, res.body);
}
