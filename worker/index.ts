import { startMonitor, stopMonitor } from "../lib/monitor";
import { closeDatabase } from "../lib/db/client";

if (!process.env.DATABASE_URL?.startsWith("postgres")) {
  throw new Error("A separate worker requires DATABASE_URL pointing to PostgreSQL. Local development uses the embedded monitor with PGlite.");
}
startMonitor();
// A dedicated worker stays alive. The embedded server already owns its event loop.
const keepAlive = setInterval(() => {}, 60_000);
let closing = false;
async function shutdown() {
  if (closing) return;
  closing = true;
  const deadline = setTimeout(() => process.exit(1), 50_000);
  try {
    await stopMonitor();
    await closeDatabase();
    clearInterval(keepAlive);
    clearTimeout(deadline);
    console.log("[monitor] Worker stopped cleanly.");
    process.exit(0);
  } catch {
    console.error("[monitor] Worker shutdown failed.");
    process.exit(1);
  }
}
process.on("SIGTERM", () => void shutdown());
process.on("SIGINT", () => void shutdown());
