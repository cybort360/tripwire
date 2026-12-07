import { apiDeps, json, sessionWallet, unauthorized } from "@/lib/server";

export async function GET(req: Request) {
  const wallet = sessionWallet(req);
  if (!wallet) return unauthorized();
  return json(200, await (await apiDeps()).repo.listFires(wallet));
}
