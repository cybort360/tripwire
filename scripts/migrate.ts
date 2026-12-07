import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";

const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!url || !/^postgres(ql)?:\/\//.test(url)) {
  throw new Error("Production migrations require a PostgreSQL DATABASE_URL.");
}
async function main(connection: string) {
 const client = postgres(connection, { max: 1, prepare: false, connect_timeout: 15 });
 try {
  // Serialize concurrent production builds on this database connection.
  await client`SELECT pg_advisory_lock(731548219)`;
  await migrate(drizzle(client), { migrationsFolder: "./drizzle" });
  console.log("[database] Production migrations completed.");
 } finally {
  await client.end({ timeout: 5 });
 }
}
void main(url).catch(() => { console.error("[database] Production migration failed. Check connectivity and migration logs."); process.exitCode = 1; });
