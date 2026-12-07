"use client";
import { Icon } from "./Icon";
import { useEffect, useState } from "react";
interface Health { state: string; lastSuccess: string | null; liveEnabled: boolean; error?: string }
export function MonitorStatus() {
  const [health, setHealth] = useState<Health | null>(null);
  useEffect(() => {
    let cancelled = false;
    async function refresh() {
      try {
        const res = await fetch("/api/status", { cache: "no-store" });
        if (!res.ok) throw new Error();
        const next = await res.json();
        if (!cancelled) setHealth(next);
      } catch { if (!cancelled) setHealth({ state: "unavailable", lastSuccess: null, liveEnabled: false }); }
    }
    void refresh();
    const timer = setInterval(() => void refresh(), 10_000);
    return () => { cancelled = true; clearInterval(timer); };
  }, []);
  return <details className="monitor-control">
    <summary aria-label={`Monitoring status: ${health?.state ?? "checking"}`}><span className={health?.state === "running" ? "monitor-running" : ""}>{health?.state === "running" ? "Monitoring" : health?.state === "degraded" ? "Data delayed" : health?.state === "offline" ? "Monitor offline" : health?.state === "unavailable" ? "Status unavailable" : "Checking status"}</span><Icon name="chevron"/></summary>
    <div className="monitor-popover"><h3>System status</h3><dl><div><dt>Monitoring</dt><dd>{health?.state ?? "Checking"}</dd></div><div><dt>Last successful check</dt><dd>{health?.lastSuccess ? new Date(health.lastSuccess).toLocaleTimeString() : "None recorded"}</dd></div><div><dt>Live execution</dt><dd>{health?.liveEnabled ? "Enabled" : "Off"}</dd></div></dl>{health?.error && <p role="status">{health.error}</p>}</div>
  </details>;
}
