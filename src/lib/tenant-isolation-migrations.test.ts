import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Tenant isolation is enforced in the app (service-role client + tenantId scoping), so the public
 * anon / authenticated roles must never be able to read tables directly. 20261120150000 revokes
 * their access; nothing after it may grant it back.
 */
const MIGRATIONS_DIR = path.join(process.cwd(), "supabase", "migrations");
const LOCK_MIGRATION = "20261120150000_lock_anon_access.sql";

const files = readdirSync(MIGRATIONS_DIR)
  .filter((name) => name.endsWith(".sql"))
  .sort();

describe("anon/authenticated lockdown", () => {
  it("has the lock migration", () => {
    expect(files).toContain(LOCK_MIGRATION);
    const sql = readFileSync(path.join(MIGRATIONS_DIR, LOCK_MIGRATION), "utf8");
    expect(sql).toMatch(/REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated/);
    expect(sql).toMatch(/ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated/);
    expect(sql).toMatch(/DROP POLICY IF EXISTS "purchase_document_import_all"/);
  });

  it("no later migration grants public tables back to anon/authenticated", () => {
    const later = files.filter((name) => name > LOCK_MIGRATION);
    const offenders: string[] = [];
    for (const name of later) {
      const sql = readFileSync(path.join(MIGRATIONS_DIR, name), "utf8");
      const grantsPublicRole = /\bGRANT\b[^;]*\bON\b[^;]*\bTO\b[^;]*\b(anon|authenticated)\b/i.test(sql);
      const openPolicy = /CREATE POLICY[^;]*\bTO\b[^;]*\b(anon|authenticated)\b[^;]*USING\s*\(\s*true\s*\)/i.test(sql);
      if (grantsPublicRole || openPolicy) offenders.push(name);
    }
    expect(offenders).toEqual([]);
  });
});
