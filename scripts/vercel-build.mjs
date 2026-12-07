import { spawnSync } from "node:child_process";

function run(script) {
  const result = spawnSync("npm", ["run", script], { stdio: "inherit", env: process.env });
  if (result.error || result.status !== 0) process.exit(result.status || 1);
}
// Preview builds never migrate the production database.
if (process.env.VERCEL_ENV === "production") run("db:migrate");
run("build");
