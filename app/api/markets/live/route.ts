import { fetchMarkets, liveForecastMarkets } from "@/lib/jupiter";
const json = (status: number, body: unknown) => Response.json(body, { status, headers: { "cache-control": "no-store", "x-tripwire-checked-at": new Date().toISOString() } });

/** GET /api/markets/live → live 5-min BTC rounds. GET ?ids=a,b → current snapshots for those markets. */
export async function GET(req: Request) {
  const ids = new URL(req.url).searchParams.get("ids");
  try {
    if (ids) return json(200, Object.fromEntries(await fetchMarkets(ids.split(",").filter(Boolean).slice(0, 10))));
    return json(200, await liveForecastMarkets());
  } catch (e) {
    return json(502, { error: (e as Error).message });
  }
}
