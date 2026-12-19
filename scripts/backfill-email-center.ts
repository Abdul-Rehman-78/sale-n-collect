/**
 * Backfill legacy document email settings (AppSetting key document_email_settings_v1)
 * into the email control center: CompanyEmailSettings and, when SMTP is configured,
 * CompanyEmailProvider 'smtp'. Idempotent: companies that already have a
 * CompanyEmailSettings row are skipped unless --force is passed.
 *
 * Usage (the react-server condition lets the server-only modules load outside Next):
 *   node --conditions=react-server --env-file=.env.local ./node_modules/tsx/dist/cli.mjs \
 *     scripts/backfill-email-center.ts [--dry-run] [--force] [--tenant=<tenantId>]
 *
 * Required env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, LLM_SECRETS_ENCRYPTION_KEY.
 * Secrets and SMTP passwords are never printed.
 */

import { createClient } from "@supabase/supabase-js";

import {
  EMAIL_BACKFILL_ACTOR,
  LEGACY_EMAIL_SETTINGS_KEY,
  mapLegacySmtpCredentials,
  mapLegacyTenantEmailSettings,
  parseLegacyTenantEmailSettings,
} from "@/lib/email-center/lifecycle/backfill";
import { saveCompanyProviderCredentials } from "@/lib/email-center/store/provider-store";
import { createSettingsStore } from "@/lib/email-center/store/settings-store";

const REQUIRED_ENV = ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "LLM_SECRETS_ENCRYPTION_KEY"] as const;

function argValue(name: string): string | undefined {
  const prefix = `--${name}=`;
  const found = process.argv.find((arg) => arg.startsWith(prefix));
  return found ? found.slice(prefix.length).trim() || undefined : undefined;
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

async function main(): Promise<number> {
  const missing = REQUIRED_ENV.filter((name) => !process.env[name]?.trim());
  if (missing.length > 0) {
    console.error(`Missing environment variables: ${missing.join(", ")}`);
    return 1;
  }

  const dryRun = process.argv.includes("--dry-run");
  const force = process.argv.includes("--force");
  const onlyTenant = argValue("tenant");

  const client = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const settings = createSettingsStore(client);

  let query = client
    .from("AppSetting")
    .select("tenantId, value")
    .eq("key", LEGACY_EMAIL_SETTINGS_KEY)
    .neq("tenantId", "platform");
  if (onlyTenant) query = query.eq("tenantId", onlyTenant);

  const { data, error } = await query;
  if (error) {
    console.error(`Could not read legacy email settings: ${error.message}`);
    return 1;
  }
  const rows = (data ?? []) as Array<{ tenantId?: unknown; value?: unknown }>;

  const counts = {
    scanned: rows.length,
    invalid: 0,
    skippedExisting: 0,
    settingsToWrite: 0,
    settingsWritten: 0,
    smtpToSave: 0,
    smtpSaved: 0,
    failed: 0,
  };

  for (const row of rows) {
    const tenantId = typeof row.tenantId === "string" ? row.tenantId.trim() : "";
    const legacy = typeof row.value === "string" ? parseLegacyTenantEmailSettings(row.value) : null;
    if (!tenantId || !legacy) {
      counts.invalid += 1;
      continue;
    }

    try {
      if (!force && (await settings.getCompanySettings(tenantId))) {
        counts.skippedExisting += 1;
        continue;
      }

      const settingsRow = mapLegacyTenantEmailSettings(legacy, tenantId);
      const smtp = mapLegacySmtpCredentials(legacy);

      if (dryRun) {
        counts.settingsToWrite += 1;
        if (smtp) counts.smtpToSave += 1;
        continue;
      }

      await settings.upsertCompanySettings(settingsRow);
      counts.settingsWritten += 1;

      if (smtp) {
        counts.smtpToSave += 1;
        await saveCompanyProviderCredentials(
          tenantId,
          "smtp",
          smtp,
          { usePlatformDefaults: false, enabled: true, updatedBy: EMAIL_BACKFILL_ACTOR },
          client,
        );
        counts.smtpSaved += 1;
      }
    } catch (err) {
      counts.failed += 1;
      console.error(`Tenant ${tenantId} failed: ${errorText(err)}`);
    }
  }

  console.log(dryRun ? "Dry run. Nothing was written." : "Backfill complete.");
  console.log(JSON.stringify(counts, null, 2));
  return counts.failed > 0 ? 1 : 0;
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((err: unknown) => {
    console.error(`Backfill aborted: ${errorText(err)}`);
    process.exitCode = 1;
  });
