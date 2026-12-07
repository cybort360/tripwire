import { getRepoAsync } from "@/lib/db/client";
import { json, sessionWallet, unauthorized } from "@/lib/server";

export async function GET(req: Request) {
  const wallet = sessionWallet(req);
  if (!wallet) return unauthorized();
  const repo = await getRepoAsync();
  const [user, fires] = await Promise.all([repo.getUser(wallet), repo.listFires(wallet)]);
  const seen = user?.alertsSeenAt?.getTime() ?? 0;
  const alerts = fires.filter(f => f.details?.mode === "alert");
  return json(200, { alerts, unread: alerts.filter(f => f.createdAt.getTime() > seen).length, checkedAt: new Date().toISOString() });
}
export async function PATCH(req: Request) {
  const wallet = sessionWallet(req);
  if (!wallet) return unauthorized();
  const body = await req.json().catch(() => ({}));
  const at = new Date(body.seenThrough);
  if (!Number.isFinite(at.getTime()) || at.getTime() > Date.now()) return json(400, { error: "Invalid alert timestamp" });
  await (await getRepoAsync()).acknowledgeAlerts(wallet, at);
  return json(200, { ok: true });
}
