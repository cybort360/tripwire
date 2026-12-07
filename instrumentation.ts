/** Runs once when a server instance starts. Next waits for it before serving, so the warm-up is started, not awaited. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { featuredCache } = await import("./lib/featured-cache");
  void featuredCache().warm();
  if (process.env.NODE_ENV === "development" || process.env.TRIPWIRE_EMBEDDED_MONITOR === "true") {
    const { startMonitor } = await import("./lib/monitor");
    startMonitor();
  }
}
