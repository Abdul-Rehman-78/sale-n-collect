"use client";

import { useState, type ReactNode } from "react";
import { useI18n } from "@/components/language-provider";
import { EmailSwitch } from "@/components/email-center/ui";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import type { ManagementMode } from "@/lib/email-center/contracts";
import { exceptionsVisible, type CompanyAccessPolicy } from "@/components/superadmin/email-center/access-rules";
import { EMAIL_BUTTON, SectionCard } from "@/components/superadmin/email-center/ui";
import { cn } from "@/lib/utils";
import { deriveAccessRows } from "./access-rows";

const ADMIN_ACCESS: CompanyAccessPolicy = {
  managementMode: "admin_managed",
  allowGmailOAuth: false,
  allowReadyRouteSelection: false,
};

/** One editable admin-configuration row: name, owner and a visible Edit control. */
function AccessRow({
  title,
  description,
  owner,
  children,
  editing,
  onToggle,
}: {
  title: string;
  description: string;
  owner: string;
  children?: ReactNode;
  editing: boolean;
  onToggle: () => void;
}) {
  const { t } = useI18n();
  return (
    <li className="flex min-w-0 flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] p-4">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-foreground">{title}</p>
          <p className="mt-0.5 break-words text-xs text-muted-foreground">{description}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {t("emailSuper.access.owner")}: <span className="font-medium text-foreground">{owner}</span>
          </p>
        </div>
        <Button
          type="button"
          variant={editing ? "secondary" : "outline"}
          aria-expanded={editing}
          className={cn(EMAIL_BUTTON, "shrink-0")}
          onClick={onToggle}
        >
          {editing ? t("emailSuper.access.editing") : t("emailSuper.access.edit")}
        </Button>
      </div>
      {children}
    </li>
  );
}

/**
 * A configuration row this screen does not store. It shows where the setting is managed
 * instead of an inert control.
 */
function ManagedElsewhereRow({ title, description, reason }: { title: string; description: string; reason: string }) {
  return (
    <li className="flex min-w-0 flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] p-4">
      <p className="text-sm font-medium text-foreground">{title}</p>
      <p className="break-words text-xs text-muted-foreground">{description}</p>
      <p className="mt-1 break-words text-xs text-muted-foreground">{reason}</p>
    </li>
  );
}

/**
 * Admin configuration access. The Email row opens an editor for who may change email
 * settings and, when superadmin manages them, the two org-admin exceptions. WhatsApp
 * and AI are not stored as access policies, so they say where they are managed.
 */
export function OrgConfigAccessCard({
  value,
  saved,
  disabled,
  dirty,
  pending,
  storedAt,
  storedBy,
  onChange,
  onSave,
}: {
  value: CompanyAccessPolicy;
  saved: CompanyAccessPolicy;
  disabled?: boolean;
  dirty: boolean;
  pending: boolean;
  storedAt: string | null;
  storedBy: string;
  onChange: (next: CompanyAccessPolicy) => void;
  onSave: () => void;
}) {
  const { t } = useI18n();
  const [editingEmail, setEditingEmail] = useState(false);
  const showExceptions = exceptionsVisible(value.managementMode);
  const rows = deriveAccessRows(saved);
  const emailRow = rows[0];
  const ownerLabel = emailRow?.editable && emailRow.owner === "superadmin" ? t("emailSuper.access.owner_superadmin") : t("emailSuper.access.owner_admin");

  function setMode(mode: string) {
    const next = mode as ManagementMode;
    onChange(next === "admin_managed" ? ADMIN_ACCESS : { ...value, managementMode: "superadmin_managed" });
  }

  function cancel() {
    onChange(saved);
    setEditingEmail(false);
  }

  const savedAt = storedAt
    ? new Date(storedAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })
    : null;

  return (
    <SectionCard id="admin-access" title={t("emailSuper.access.title")} description={t("emailSuper.access.description")}>
      <div className="flex min-w-0 flex-col gap-4">
        <ul className="flex min-w-0 flex-col gap-3">
          <AccessRow
            title={t("emailSuper.access.email")}
            description={t("emailSuper.access.email_desc")}
            owner={ownerLabel}
            editing={editingEmail}
            onToggle={() => setEditingEmail((open) => !open)}
          >
            {editingEmail ? (
              <form
                className="flex min-w-0 flex-col gap-5 border-t border-[var(--color-border-subtle)] pt-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  onSave();
                }}
              >
                <Field>
                  <FieldLabel htmlFor="email-access-mode">{t("emailSuper.access.who_can_change")}</FieldLabel>
                  <ErpDropdown
                    id="email-access-mode"
                    value={value.managementMode}
                    options={[
                      { value: "superadmin_managed", label: t("emailSuper.access.superadmin_managed") },
                      { value: "admin_managed", label: t("emailSuper.access.admin_managed") },
                    ]}
                    onChange={setMode}
                    size="lg"
                    disabled={disabled || pending}
                    className="w-full sm:max-w-sm"
                  />
                </Field>

                <fieldset className="flex min-w-0 flex-col gap-3">
                  <legend className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
                    {t("emailSuper.access.exceptions_title")}
                  </legend>
                  {showExceptions ? (
                    <>
                      <ExceptionRow
                        label={t("emailSuper.access.gmail_oauth")}
                        helper={t("emailSuper.access.gmail_oauth_help")}
                        checked={value.allowGmailOAuth}
                        disabled={disabled || pending}
                        onChange={(next) => onChange({ ...value, allowGmailOAuth: next })}
                      />
                      <ExceptionRow
                        label={t("emailSuper.access.ready_route")}
                        helper={t("emailSuper.access.ready_route_help")}
                        checked={value.allowReadyRouteSelection}
                        disabled={disabled || pending}
                        onChange={(next) => onChange({ ...value, allowReadyRouteSelection: next })}
                      />
                    </>
                  ) : (
                    <p className="text-xs text-muted-foreground">{t("emailSuper.access.admin_clears_exceptions")}</p>
                  )}
                </fieldset>

                <div className="flex min-w-0 flex-col gap-2 sm:flex-row">
                  <Button type="submit" className={EMAIL_BUTTON} disabled={!dirty || pending || disabled}>
                    {t("emailSuper.common.save")}
                  </Button>
                  <Button type="button" variant="outline" className={EMAIL_BUTTON} disabled={pending} onClick={cancel}>
                    {t("emailSuper.common.cancel")}
                  </Button>
                </div>
              </form>
            ) : null}
          </AccessRow>

          {rows.map((row) =>
            row.editable ? null : (
              <ManagedElsewhereRow
                key={row.key}
                title={t(row.key === "whatsapp" ? "emailSuper.access.whatsapp" : "emailSuper.access.ai")}
                description={t(row.key === "whatsapp" ? "emailSuper.access.whatsapp_desc" : "emailSuper.access.ai_desc")}
                reason={t(row.reasonKey)}
              />
            ),
          )}
        </ul>

        <p className="text-xs text-muted-foreground">
          {savedAt
            ? t("emailSuper.access.last_saved", { date: savedAt, by: storedBy || t("emailSuper.access.unknown_editor") })
            : t("emailSuper.access.never_saved")}
        </p>
      </div>
    </SectionCard>
  );
}

function ExceptionRow({
  label,
  helper,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  helper: string;
  checked: boolean;
  disabled: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="flex min-w-0 items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-sm font-medium text-foreground">{label}</p>
        <p className="mt-0.5 break-words text-xs text-muted-foreground">{helper}</p>
      </div>
      <EmailSwitch aria-label={label} checked={checked} disabled={disabled} onCheckedChange={onChange} />
    </div>
  );
}
