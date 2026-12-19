"use client";

import { useState, useTransition } from "react";
import { AppLink as Link } from "@/components/loading/app-link";
import { Landmark } from "lucide-react";
import { toast } from "sonner";
import { savePlatformSettingsAction } from "@/actions/platform";
import { formatEmptyCell } from "@/components/platform/format-empty-cell";
import {
  PLATFORM_TABLE_CELL,
  PLATFORM_TABLE_HEAD,
  PLATFORM_TABLE_ROW,
  PlatformMobileCardList,
  PlatformStatusLabel,
  PlatformTableEmptyRow,
  PlatformTableShell,
} from "@/components/platform/platform-table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldLabel } from "@/components/ui/field";
import { FormDropdown } from "@/components/ui/dropdown-01";
import { roleLabel } from "@/lib/auth/roles";
import type { PlatformSettings } from "@/lib/platform-settings";
import { cn } from "@/lib/utils";

const ENV_OPTIONS = [
  { value: "sandbox", label: "Sandbox" },
  { value: "production", label: "Production" },
];

const CARD_CLASS =
  "rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-4";

type PlatformAccountRow = {
  id: string;
  name: string;
  email: string;
  role: string;
  active: boolean;
};

export function PlatformSettingsForm({
  settings,
  platformAccounts,
}: {
  settings: PlatformSettings;
  platformAccounts: PlatformAccountRow[];
}) {
  const [environment, setEnvironment] = useState<string>(settings.defaultFbrEnvironment);
  const [pending, start] = useTransition();

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);

    start(async () => {
      const result = await savePlatformSettingsAction({
        defaultFbrEnvironment: environment === "production" ? "production" : "sandbox",
        signupApprovalRequired: data.get("signupApprovalRequired") === "on",
        selfSignupEnabled: data.get("selfSignupEnabled") === "on",
        defaultInvoiceNotesLabel: String(data.get("defaultInvoiceNotesLabel") || ""),
        defaultInvoiceTaxRate: Number(data.get("defaultInvoiceTaxRate") || 18),
        invitationExpiryHours: Number(data.get("invitationExpiryHours") || 72),
      });

      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success("Platform settings saved");
    });
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5 sm:gap-6">
      {settings.selfSignupEnabled ? (
        <input type="hidden" name="selfSignupEnabled" value="on" />
      ) : null}

      <section className={CARD_CLASS}>
        <h2 className="erp-title text-base text-balance">Onboarding</h2>

        <label className="mt-4 flex min-h-10 items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="signupApprovalRequired"
            defaultChecked={settings.signupApprovalRequired}
            className="size-4 shrink-0"
            disabled={pending}
          />
          New companies wait for approval before admin sign-in
        </label>

        <div className="mt-4 max-w-xs">
          <Field>
            <FieldLabel htmlFor="invitationExpiryHours">Registration link validity (hours)</FieldLabel>
            <Input
              id="invitationExpiryHours"
              name="invitationExpiryHours"
              type="number"
              min={1}
              max={720}
              defaultValue={settings.invitationExpiryHours}
              disabled={pending}
            />
          </Field>
        </div>
      </section>

      <section className={CARD_CLASS}>
        <h2 className="erp-title text-base text-balance">Defaults</h2>

        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <Field>
            <FieldLabel htmlFor="defaultFbrEnvironment">
              Default FBR environment (new companies)
            </FieldLabel>
            <FormDropdown
              id="defaultFbrEnvironment"
              value={environment}
              onChange={setEnvironment}
              options={ENV_OPTIONS}
              aria-label="Default FBR environment"
              disabled={pending}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="defaultInvoiceTaxRate">Default sales tax %</FieldLabel>
            <Input
              id="defaultInvoiceTaxRate"
              name="defaultInvoiceTaxRate"
              type="number"
              min={0}
              max={100}
              step="0.01"
              defaultValue={settings.defaultInvoiceTaxRate}
              disabled={pending}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="defaultInvoiceNotesLabel">Default invoice notes label</FieldLabel>
            <Input
              id="defaultInvoiceNotesLabel"
              name="defaultInvoiceNotesLabel"
              defaultValue={settings.defaultInvoiceNotesLabel}
              disabled={pending}
            />
          </Field>
        </div>
      </section>

      <Link
        href="/superadmin/tax"
        className="flex min-h-10 items-center gap-3 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card px-4 py-2.5 transition-colors hover:bg-[var(--color-field)]"
      >
        <Landmark className="size-5 shrink-0" aria-hidden />
        <span className="min-w-0">
          <span className="block text-sm font-medium">FBR tax reference</span>
          <span className="block text-xs text-pretty text-muted-foreground">
            Sale types, line fields, PRAL codes, sector scenarios
          </span>
        </span>
      </Link>

      <section className="flex flex-col gap-3">
        <h2 className="erp-title text-base text-balance">Platform accounts</h2>
        <div className="hidden md:block">
          <PlatformTableShell aria-label="Platform accounts" minWidth={520}>
            <thead>
              <tr>
                <th className={PLATFORM_TABLE_HEAD}>Name</th>
                <th className={PLATFORM_TABLE_HEAD}>Email</th>
                <th className={PLATFORM_TABLE_HEAD}>Role</th>
                <th className={PLATFORM_TABLE_HEAD}>Status</th>
              </tr>
            </thead>
            <tbody>
              {platformAccounts.length === 0 ? (
                <PlatformTableEmptyRow colSpan={4}>No platform accounts.</PlatformTableEmptyRow>
              ) : (
                platformAccounts.map((account) => (
                  <tr key={account.id} className={PLATFORM_TABLE_ROW}>
                    <td className={cn(PLATFORM_TABLE_CELL, "font-medium")}>
                      {formatEmptyCell(account.name)}
                    </td>
                    <td className={PLATFORM_TABLE_CELL}>{formatEmptyCell(account.email)}</td>
                    <td className={PLATFORM_TABLE_CELL}>{roleLabel(account.role)}</td>
                    <td className={PLATFORM_TABLE_CELL}>
                      <PlatformStatusLabel
                        label={account.active ? "Active" : "Inactive"}
                        variant={account.active ? "success" : "muted"}
                      />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </PlatformTableShell>
        </div>
        <PlatformMobileCardList>
          {platformAccounts.length === 0 ? (
            <p className="p-6 text-center text-sm text-muted-foreground">No platform accounts.</p>
          ) : (
            platformAccounts.map((account) => (
              <article key={account.id} className="space-y-2 p-4">
                <p className="font-medium">{formatEmptyCell(account.name)}</p>
                <p className="text-sm text-muted-foreground break-all">{formatEmptyCell(account.email)}</p>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="text-sm text-muted-foreground">{roleLabel(account.role)}</span>
                  <PlatformStatusLabel
                    label={account.active ? "Active" : "Inactive"}
                    variant={account.active ? "success" : "muted"}
                  />
                </div>
              </article>
            ))
          )}
        </PlatformMobileCardList>
      </section>

      <div className="flex justify-end">
        <Button
          type="submit"
          disabled={pending}
          className="transition-transform active:scale-[0.96]"
        >
          {pending ? "Saving…" : "Save platform settings"}
        </Button>
      </div>
    </form>
  );
}
