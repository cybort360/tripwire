import { getRepoAsync } from "@/lib/db/client";
import { json } from "@/lib/server";

export async function GET() {
  try {
    const row = await (await getRepoAsync()).monitorStatus();
    const now = Date.now();
    const active = !!row && row.leaseUntil.getTime() > now;
    const recent = !!row?.lastSuccess && now - row.lastSuccess.getTime() < 60_000;
    return json(200, { state: active && recent && !row?.lastError ? "running" : active ? "degraded" : "offline", lastAttempt: row?.lastAttempt ?? null, lastSuccess: row?.lastSuccess ?? null, error: row?.lastError ?? null, liveEnabled: active && row?.liveEnabled === true, intervalSeconds: 15, checkedAt: new Date() });
  } catch { return json(503, { state: "unavailable", error: "Monitoring status unavailable." }); }
}
