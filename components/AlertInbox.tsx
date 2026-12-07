"use client";
import { useEffect, useState } from "react";

export function AlertInbox({ onOpen }: { onOpen: () => void }) {
  const [unread, setUnread] = useState(0);
  const [checkedAt, setCheckedAt] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    async function refresh() {
      try {
        const res = await fetch("/api/alerts", { cache: "no-store" });
        if (!res.ok) return;
        const body = await res.json();
        if (!cancelled) { setUnread(body.unread); setCheckedAt(body.checkedAt); }
      } catch { /* The activity log remains available during a notification refresh failure. */ }
    }
    void refresh();
    const timer = setInterval(() => void refresh(), 10_000);
    return () => { cancelled = true; clearInterval(timer); };
  }, []);
  async function open() {
    onOpen();
    if (!checkedAt) return;
    try {
      const res = await fetch("/api/alerts", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ seenThrough: checkedAt }) });
      if (res.ok) setUnread(0);
    } catch { /* Leave the unread count intact if acknowledgement fails. */ }
  }
  return <button className="quiet alert-inbox" onClick={() => void open()} aria-label={`Alerts, ${unread} unread`}>Alerts{unread > 0 && <span aria-live="polite">{unread}</span>}</button>;
}
