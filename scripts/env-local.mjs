// Writes .env.local from the running local Supabase stack (`npm run db:env`).
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";

const raw = execFileSync("npx", ["supabase", "status", "-o", "json"], { encoding: "utf8" });
const status = JSON.parse(raw.slice(raw.indexOf("{")));
const pick = (...keys) => keys.map((k) => status[k]).find(Boolean);

const url = pick("API_URL");
const publishable = pick("PUBLISHABLE_KEY", "ANON_KEY");
const secret = pick("SECRET_KEY", "SERVICE_ROLE_KEY");
if (!url || !publishable || !secret) {
  console.error("Could not read keys from `supabase status`. Is the stack running (npm run db:start)?");
  process.exit(1);
}

writeFileSync(
  ".env.local",
  [
    `NEXT_PUBLIC_SUPABASE_URL=${url}`,
    `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=${publishable}`,
    `SUPABASE_SECRET_KEY=${secret}`,
    "",
  ].join("\n"),
);
console.log("Wrote .env.local for", url);
