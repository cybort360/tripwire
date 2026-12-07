import { featuredCache } from "@/lib/featured-cache";
export async function GET() {
  try {
    const cache = featuredCache();
    const markets = await cache.get();
    return Response.json(markets, { headers: { "cache-control": "no-store", "x-tripwire-checked-at": cache.checkedAt() ?? "" } });
  } catch { return Response.json({ error: "Current Jupiter markets are unavailable. Please retry." }, { status: 502, headers: { "cache-control": "no-store" } }); }
}
