import { searchEvents } from "@/lib/jupiter";
const json = (status: number, body: unknown) => Response.json(body, { status, headers: { "cache-control": "no-store", "x-tripwire-checked-at": new Date().toISOString() } });

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams.get("q")?.trim();
  if (!q) return json(400, { error: "q is required" });
  try {
    return json(200, await searchEvents(q));
  } catch (e) {
    return json(502, { error: (e as Error).message });
  }
}
