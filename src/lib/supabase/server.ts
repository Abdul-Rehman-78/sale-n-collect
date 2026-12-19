import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { countingFetch } from "@/lib/cpu-meter-frames";

let client: SupabaseClient | null = null;
let serviceClient: SupabaseClient | null = null;

/**
 * With CPU_METER=1 every request goes through countingFetch, so metered operations report their
 * Supabase round trips (meta.db). Off by default: the stock fetch is used.
 */
function clientOptions() {
  return {
    auth: { persistSession: false, autoRefreshToken: false },
    ...(process.env.CPU_METER === "1" ? { global: { fetch: countingFetch } } : {}),
  };
}

/** Privileged RPCs must never fall back to the public anonymous key. */
export function getSupabaseServiceRole() {
  if (serviceClient) return serviceClient;
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Financial-year management requires the server’s Supabase service-role configuration.");
  serviceClient = createClient(url, key, clientOptions());
  return serviceClient;
}

export function getSupabase() {
  if (client) return client;

  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  // Tenant isolation lives in the app layer and every table is service-role only, so the app must
  // never silently degrade to the public anon key.
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    throw new Error(
      "Missing Supabase env: set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local"
    );
  }

  client = createClient(url, key, clientOptions());
  return client;
}
