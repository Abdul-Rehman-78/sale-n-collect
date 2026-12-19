/**
 * One-off: set bcrypt password for AppUser u0 (platform superadmin).
 * Usage: node scripts/set-u0-password.mjs
 */
import { config } from "dotenv";
import bcrypt from "bcryptjs";
import { createClient } from "@supabase/supabase-js";

config({ path: ".env.local" });

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;
if (!url || !key) {
  console.error("Missing SUPABASE_URL or key in .env.local");
  process.exit(1);
}

const sb = createClient(url, key);
const userId = "u0";
const password = "Demo@123";
const passwordKey = `user_password_${userId}`;

const { data: user, error: userErr } = await sb.from("AppUser").select("id,email,role,active").eq("id", userId).maybeSingle();
if (userErr) {
  console.error(userErr.message);
  process.exit(1);
}
console.log("user", user ?? "NOT FOUND");
if (!user) process.exit(1);

const hash = await bcrypt.hash(password, 12);
const { data: existing } = await sb.from("AppSetting").select("id").eq("key", passwordKey).maybeSingle();

if (existing?.id) {
  const { error } = await sb.from("AppSetting").update({ value: hash }).eq("id", existing.id);
  if (error) {
    console.error(error.message);
    process.exit(1);
  }
  console.log("Updated password for u0");
} else {
  const { error } = await sb.from("AppSetting").insert({
    id: crypto.randomUUID(),
    tenantId: "platform",
    key: passwordKey,
    value: hash,
  });
  if (error) {
    console.error(error.message);
    process.exit(1);
  }
  console.log("Created password for u0");
}
