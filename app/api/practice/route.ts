import { getRepoAsync } from "@/lib/db/client";
import { phoenixQuote, practiceContext } from "@/lib/practice";
import { json, sessionWallet, unauthorized } from "@/lib/server";

export async function GET(req: Request) {
  const wallet = sessionWallet(req);
  if (!wallet) return unauthorized();
  const symbol = new URL(req.url).searchParams.get("symbol") ?? "SOL";
  if (!/^[A-Z0-9]{1,12}$/.test(symbol)) return json(400, { error: "Invalid market symbol" });
  try {
    const repo = await getRepoAsync();
    const account = await repo.getPractice(wallet);
    const symbols = [...new Set([...Object.keys(account.positions), symbol])];
    const quotes = Object.fromEntries(await Promise.all(symbols.map(async s => [s, await phoenixQuote(s)])));
    return json(200, { mode: "practice", symbol, ...practiceContext(account, symbol, quotes), balance: account.balance, positions: account.positions });
  } catch { return json(502, { error: "Live prices unavailable. Virtual balance is unchanged." }); }
}
