import { config } from "dotenv";

config({ path: ".env.local" });

if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SECRET_KEY) {
  throw new Error("DB tests need the local stack: run `npm run db:start && npm run db:env` first.");
}
