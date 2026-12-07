import { getRepoAsync } from "@/lib/db/client";
import { parseLimits } from "@/lib/limits";
import { json, sessionWallet, unauthorized } from "@/lib/server";
export async function GET(req: Request) {
  const wallet = sessionWallet(req);
  if (!wallet) return unauthorized();
  return json(200, await (await getRepoAsync()).getLimits(wallet));
}
export async function PATCH(req: Request) {
  const wallet = sessionWallet(req);
  if (!wallet) return unauthorized();
  let limits;
  try { limits = parseLimits(await req.json()); } catch (e) { return json(400, { error: e instanceof Error ? e.message : "Invalid limits" }); }
  const repo = await getRepoAsync();
  await repo.ensureUser(wallet);
  await repo.saveLimits(wallet, limits);
  return json(200, limits);
}
