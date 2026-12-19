/**
 * One-off: seed OrgPermissionPolicy for every company (idempotent).
 * Run: node scripts/backfill-org-permissions.mjs
 */
import { config } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";

config({ path: ".env.local" });

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;
if (!url || !key) {
  console.error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local");
  process.exit(1);
}

const require = createRequire(import.meta.url);
/** @type {string[]} */
const keys = require("../src/lib/permissions/catalog.ts").ALL_PERMISSION_KEYS;

const sb = createClient(url, key);
const now = new Date().toISOString();

const { data: companies, error: cErr } = await sb.from("Company").select("tenantId");
if (cErr) throw cErr;

for (const { tenantId } of companies ?? []) {
  if (tenantId === "platform") continue;

  const { data: existing } = await sb
    .from("OrgPermissionPolicy")
    .select("permissionKey")
    .eq("tenantId", tenantId);

  const have = new Set((existing ?? []).map((r) => r.permissionKey));
  const missing = keys.filter((k) => !have.has(k));
  if (missing.length === 0) {
    console.log(tenantId, "ok");
    continue;
  }

  const rows = missing.map((permissionKey) => ({
    id: randomUUID(),
    tenantId,
    permissionKey,
    enabled: false,
    updatedBy: null,
    createdAt: now,
    updatedAt: now,
  }));

  const { error } = await sb.from("OrgPermissionPolicy").insert(rows);
  if (error) throw error;
  console.log(tenantId, `+${missing.length} keys`);
}
