"use client";

import { useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import {
  saveCompanyAiAccessForSuperadmin,
  saveCompanyWhatsAppAccessForSuperadmin,
  type CompanyAdminAccessView,
} from "@/actions/superadmin-company-access";
import { saveCompanyAccessPolicyAction } from "@/actions/email-center/superadmin";
import { useLoadingRouter as useRouter } from "@/components/loading/loading-provider";
import { EmailSwitch } from "@/components/email-center/ui";
import { Button } from "@/components/ui/button";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { EMAIL_BUTTON, SectionCard } from "@/components/superadmin/email-center/ui";
import {
  exceptionsVisible,
  type CompanyAccessPolicy,
} from "@/components/superadmin/email-center/access-rules";
import type { CompanyAdminAiAccess, ConfigAccessMode } from "@/lib/company-admin-config-access";
import type { ManagementMode } from "@/lib/email-center/contracts";

const MODE_OPTIONS = [
  { value: "admin_managed", label: "Company admin manages" },
  { value: "superadmin_managed", label: "Platform manages" },
];

const ADMIN_MANAGED_EMAIL: CompanyAccessPolicy = {
  managementMode: "admin_managed",
  allowGmailOAuth: false,
  allowReadyRouteSelection: false,
};

/**
 * Company admin access for one company: who may change Email, WhatsApp and AI. The superadmin
 * sets these; the company admin's own settings screens read them. Staff accounts are not here.
 */
export function CompanyAdminAccessPanel({
  tenantId,
  initial,
}: {
  tenantId: string;
  initial: CompanyAdminAccessView;
}) {
  return (
    <SectionCard id="company-admin-access" title="Company admin access">
      <div className="flex min-w-0 flex-col gap-3">
        <ul className="grid min-w-0 gap-3 md:grid-cols-2">
          <EmailAccessRow tenantId={tenantId} initial={initial.email} />
          <WhatsAppAccessRow tenantId={tenantId} initial={initial.whatsapp.managementMode} />
        </ul>
        <ul className="flex min-w-0 flex-col gap-3">
          <AiAccessRow tenantId={tenantId} initial={initial.ai} />
        </ul>
      </div>
    </SectionCard>
  );
}

function AccessRowShell({
  title,
  dirty,
  pending,
  onSave,
  onCancel,
  children,
}: {
  title: string;
  dirty: boolean;
  pending: boolean;
  onSave: () => void;
  onCancel: () => void;
  children: ReactNode;
}) {
  return (
    <li className="flex min-w-0 flex-col gap-4 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] p-4">
      <p className="text-sm font-medium text-foreground">{title}</p>
      {children}
      {dirty ? (
        <div className="flex min-w-0 flex-col gap-2 sm:flex-row">
          <Button type="button" className={EMAIL_BUTTON} disabled={pending} onClick={onSave}>
            Save
          </Button>
          <Button type="button" variant="outline" className={EMAIL_BUTTON} disabled={pending} onClick={onCancel}>
            Cancel
          </Button>
        </div>
      ) : null}
    </li>
  );
}

function EmailAccessRow({
  tenantId,
  initial,
}: {
  tenantId: string;
  initial: CompanyAccessPolicy & { storedAt: string | null; storedBy: string };
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [saved, setSaved] = useState<CompanyAccessPolicy>(initial);
  const [draft, setDraft] = useState<CompanyAccessPolicy>(initial);
  const dirty =
    draft.managementMode !== saved.managementMode ||
    draft.allowGmailOAuth !== saved.allowGmailOAuth ||
    draft.allowReadyRouteSelection !== saved.allowReadyRouteSelection;

  function setMode(value: string) {
    const mode = value as ManagementMode;
    setDraft(mode === "admin_managed" ? ADMIN_MANAGED_EMAIL : { ...draft, managementMode: "superadmin_managed" });
  }

  function save() {
    start(async () => {
      const result = await saveCompanyAccessPolicyAction(tenantId, {
        managementMode: draft.managementMode,
        allowGmailOAuth: draft.allowGmailOAuth,
        allowReadyRouteSelection: draft.allowReadyRouteSelection,
      });
      if (!result.ok) {
        toast.error(result.message || "Could not save email access.");
        return;
      }
      // Admin-managed clears the exceptions on the server, so the saved copy does the same.
      const next = draft.managementMode === "admin_managed" ? ADMIN_MANAGED_EMAIL : draft;
      setSaved(next);
      setDraft(next);
      toast.success("Email access saved");
      router.refresh();
    });
  }

  return (
    <AccessRowShell
      title="Email"
      dirty={dirty}
      pending={pending}
      onSave={save}
      onCancel={() => setDraft(saved)}
    >
      <div className="flex min-w-0 flex-col gap-4">
        <ErpDropdown
          id="company-email-access-mode"
          value={draft.managementMode}
          options={MODE_OPTIONS}
          onChange={setMode}
          size="lg"
          disabled={pending}
          aria-label="Who may change email settings"
          className="w-full sm:max-w-sm"
        />
        {exceptionsVisible(draft.managementMode) ? (
          <div className="flex min-w-0 flex-col gap-3">
            <ExceptionSwitch
              label="Allow Gmail reconnect"
              helper="The company admin may reconnect Gmail OAuth."
              checked={draft.allowGmailOAuth}
              disabled={pending}
              onChange={(next) => setDraft({ ...draft, allowGmailOAuth: next })}
            />
            <ExceptionSwitch
              label="Allow ready route selection"
              helper="The company admin may pick a ready sending route."
              checked={draft.allowReadyRouteSelection}
              disabled={pending}
              onChange={(next) => setDraft({ ...draft, allowReadyRouteSelection: next })}
            />
          </div>
        ) : null}
      </div>
    </AccessRowShell>
  );
}

function WhatsAppAccessRow({ tenantId, initial }: { tenantId: string; initial: ConfigAccessMode }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [saved, setSaved] = useState<ConfigAccessMode>(initial);
  const [draft, setDraft] = useState<ConfigAccessMode>(initial);

  function save() {
    start(async () => {
      const result = await saveCompanyWhatsAppAccessForSuperadmin(tenantId, draft);
      if (!result.ok) {
        toast.error(result.message || "Could not save WhatsApp access.");
        return;
      }
      setSaved(draft);
      toast.success("WhatsApp access saved");
      router.refresh();
    });
  }

  return (
    <AccessRowShell
      title="WhatsApp"
      dirty={draft !== saved}
      pending={pending}
      onSave={save}
      onCancel={() => setDraft(saved)}
    >
      <ErpDropdown
        id="company-whatsapp-access-mode"
        value={draft}
        options={MODE_OPTIONS}
        onChange={(value) => setDraft(value as ConfigAccessMode)}
        size="lg"
        disabled={pending}
        aria-label="Who may change WhatsApp settings"
        className="w-full sm:max-w-sm"
      />
    </AccessRowShell>
  );
}

function AiAccessRow({ tenantId, initial }: { tenantId: string; initial: CompanyAdminAiAccess }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [saved, setSaved] = useState<CompanyAdminAiAccess>(initial);
  const [draft, setDraft] = useState<CompanyAdminAiAccess>(initial);

  function save() {
    start(async () => {
      const result = await saveCompanyAiAccessForSuperadmin(tenantId, draft);
      if (!result.ok) {
        toast.error(result.message || "Could not save AI access.");
        return;
      }
      setSaved(draft);
      toast.success("AI access saved");
      router.refresh();
    });
  }

  return (
    <AccessRowShell
      title="AI"
      dirty={draft.allowAdminManagement !== saved.allowAdminManagement}
      pending={pending}
      onSave={save}
      onCancel={() => setDraft(saved)}
    >
      <ExceptionSwitch
        label="Company admins can change AI settings"
        checked={draft.allowAdminManagement}
        disabled={pending}
        onChange={(next) => setDraft({ allowAdminManagement: next })}
      />
    </AccessRowShell>
  );
}

function ExceptionSwitch({
  label,
  helper,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  helper?: string;
  checked: boolean;
  disabled: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="flex min-w-0 items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-sm font-medium text-foreground">{label}</p>
        {helper ? <p className="mt-0.5 break-words text-xs text-muted-foreground">{helper}</p> : null}
      </div>
      <EmailSwitch aria-label={label} checked={checked} disabled={disabled} onCheckedChange={onChange} />
    </div>
  );
}
