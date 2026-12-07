import { drizzle as drizzlePg } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { createRepo, type Db, type Repo } from "./rules";
import * as schema from "./schema";

const runtime = globalThis as typeof globalThis & { tripwireRepo?: Promise<Repo>; tripwireCloseDatabase?: () => Promise<void>; tripwireStopping?: boolean; tripwireStopMonitor?: () => void | Promise<void>; tripwireShutdownInstalled?: boolean };

export async function closeDatabase() {
  await runtime.tripwireCloseDatabase?.();
}

/**
 * One shared repo per process.
 * DATABASE_URL=postgres://… → hosted Postgres (production).
 * DATABASE_URL unset or "pglite:<dir>" → local on-disk PGlite with migrations applied (dev only).
 */
export function getRepoAsync(): Promise<Repo> {
  runtime.tripwireRepo ??= (async () => {
    const url = process.env.DATABASE_URL ?? "";
    if (url.startsWith("postgres")) {
      const client = postgres(url, { max: 2, prepare: false, idle_timeout: 20, connect_timeout: 15, max_lifetime: 300 });
      runtime.tripwireCloseDatabase = () => client.end({ timeout: 5 });
      return createRepo(drizzlePg({ client, schema }) as unknown as Db);
    }
    if (process.env.NODE_ENV === "production") throw new Error("Production requires a hosted PostgreSQL DATABASE_URL.");
    const { PGlite } = await import("@electric-sql/pglite");
    const { drizzle } = await import("drizzle-orm/pglite");
    const { migrate } = await import("drizzle-orm/pglite/migrator");
    const client = new PGlite(url.replace(/^pglite:/, "") || ".pglite", { relaxedDurability: false });
    runtime.tripwireCloseDatabase = () => client.close();
    if (process.env.NEXT_MANUAL_SIG_HANDLE && !runtime.tripwireShutdownInstalled) {
      runtime.tripwireShutdownInstalled = true;
      let closing = false;
      const shutdown = async () => {
        if (closing) return;
        closing = true; runtime.tripwireStopping = true;
        try {
          await runtime.tripwireStopMonitor?.();
          await client.close();
          console.log("[database] Local database closed cleanly.");
          process.exit(0);
        } catch (error) {
          console.error("[database] Shutdown failed", error);
          process.exit(1);
        }
      };
      process.on("SIGTERM", () => void shutdown());
      process.on("SIGINT", () => void shutdown());
    }
    const db = drizzle({ client, schema });
    await migrate(db, { migrationsFolder: "./drizzle" });
    return createRepo(db as unknown as Db);
  })();
  return runtime.tripwireRepo;
}
