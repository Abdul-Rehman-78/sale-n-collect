"use client";

import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { setSuperadminMessageTemplateGrants } from "@/actions/superadmin-message-template-grants";
import { useI18n } from "@/components/language-provider";
import { useLoadingRouter as useRouter } from "@/components/loading/loading-provider";
import { EmailBadgeCount, EmailSectionCard, EmailSwitch } from "@/components/email-center/ui";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { Field, FieldLabel } from "@/components/ui/field";
import type { CompanyMessageTemplatePreviews } from "@/lib/company-workspace";
import type { MessageKey } from "@/lib/i18n/message-keys";
import { templatesEmailHref, TEMPLATE_PREVIEW_IDS, type TemplatePreviewId } from "./email-tabs";

type GrantId = TemplatePreviewId;

const NAME_KEY: Record<GrantId, MessageKey> = {
  "document-followup": "emailSuper.templates.followup.name",
  "document-followup-isp": "emailSuper.templates.isp.name",
  "document-whatsapp": "emailSuper.templates.whatsapp.name",
};

export type TemplateOrgOption = { tenantId: string; companyName: string };

/**
 * Platform email templates. Grants are per organization; the live preview shows the
 * merge output for a granted template. Nothing here changes the org HTML catalog.
 */
export function PlatformTemplatesTab({
  organizations,
  selectedTenantId,
  previewId,
  grants,
  previews,
}: {
  organizations: TemplateOrgOption[];
  selectedTenantId: string | null;
  previewId: TemplatePreviewId;
  grants: GrantId[];
  previews: CompanyMessageTemplatePreviews | null;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [localGrants, setLocalGrants] = useState<GrantId[]>(grants);
  // The previewed template is local state: switching it must not start a server navigation.
  // The URL is updated in place so the selection can still be shared or reloaded.
  const [activePreview, setActivePreview] = useState<TemplatePreviewId>(previewId);

  const orgValue = selectedTenantId ?? "";
  const orgOptions = useMemo(
    () => organizations.map((org) => ({ value: org.tenantId, label: org.companyName || org.tenantId })),
    [organizations],
  );
  const previewOptions = TEMPLATE_PREVIEW_IDS.map((id) => ({ value: id, label: t(NAME_KEY[id]) }));

  function toggle(id: GrantId, enabled: boolean) {
    if (!selectedTenantId) return;
    const next = TEMPLATE_PREVIEW_IDS.filter((item) => (item === id ? enabled : localGrants.includes(item)));
    setLocalGrants(next);
    startTransition(async () => {
      const result = await setSuperadminMessageTemplateGrants(selectedTenantId, [...next]);
      if (!result.ok) {
        setLocalGrants(grants);
        toast.error(t("emailSuper.templates.save_failed"));
        return;
      }
      setLocalGrants(result.grants as GrantId[]);
      toast.success(t("emailSuper.templates.saved"));
      router.refresh({ feedback: "silent" });
    });
  }

  const granted = localGrants.includes(activePreview);
  const previewSubject =
    activePreview === "document-followup"
      ? previews?.emailPreviewSubject
      : activePreview === "document-followup-isp"
        ? previews?.ispEmailPreviewSubject
        : undefined;
  const previewHtml =
    activePreview === "document-followup"
      ? previews?.emailPreviewHtml
      : activePreview === "document-followup-isp"
        ? previews?.ispEmailPreviewHtml
        : undefined;
  const previewText = activePreview === "document-whatsapp" ? previews?.whatsAppBody : undefined;
  const hasPreview = Boolean(previewHtml || previewText);

  /** Switches the previewed template in place: no server navigation, no page loader. */
  function selectPreview(id: TemplatePreviewId) {
    setActivePreview(id);
    window.history.replaceState(
      window.history.state,
      "",
      templatesEmailHref({ org: selectedTenantId, preview: id }),
    );
  }

  /** Organization changes still load that organization's data from the server. */
  function navigate(next: { org: string | null }) {
    router.push(templatesEmailHref({ org: next.org, preview: activePreview }));
  }

  if (organizations.length === 0) {
    return (
      <p className="rounded-[var(--radius-card)] border border-dashed border-[var(--color-border-subtle)] p-6 text-center text-sm text-muted-foreground">
        {t("emailSuper.templates.no_organizations")}
      </p>
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <EmailSectionCard title={null}>
        <div className="grid min-w-0 gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="templates-org">{t("emailSuper.templates.organization")}</FieldLabel>
            <ErpDropdown
              id="templates-org"
              value={orgValue}
              options={orgOptions}
              onChange={(value) => navigate({ org: value })}
              size="lg"
              disabled={pending}
              className="w-full"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="templates-preview">{t("emailSuper.templates.preview_template")}</FieldLabel>
            <ErpDropdown
              id="templates-preview"
              value={activePreview}
              options={previewOptions}
              onChange={(value) => selectPreview(value as TemplatePreviewId)}
              size="lg"
              className="w-full"
            />
          </Field>
        </div>
      </EmailSectionCard>

      <div className="grid min-w-0 gap-4 lg:grid-cols-2">
        <EmailSectionCard
          title={t("emailSuper.templates.list_title")}
          badge={
            <EmailBadgeCount
              count={localGrants.length}
              total={TEMPLATE_PREVIEW_IDS.length}
              tone="violet"
              ariaLabel={t("emailSuper.templates.granted_aria", {
                count: localGrants.length,
                total: TEMPLATE_PREVIEW_IDS.length,
              })}
            />
          }
        >
          <ul className="flex min-w-0 flex-col divide-y divide-[var(--color-border-subtle)]">
            {TEMPLATE_PREVIEW_IDS.map((id) => {
              const name = t(NAME_KEY[id]);
              return (
                <li key={id} className="flex min-w-0 items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
                  <button
                    type="button"
                    aria-pressed={activePreview === id}
                    onClick={() => selectPreview(id)}
                    className={`min-w-0 flex-1 rounded-lg px-2 py-1 text-left text-sm font-medium text-foreground transition-colors hover:bg-[var(--color-field)] ${
                      activePreview === id ? "bg-[var(--color-field)]" : ""
                    }`}
                  >
                    {name}
                  </button>
                  <EmailSwitch
                    aria-label={name}
                    checked={localGrants.includes(id)}
                    disabled={pending || !selectedTenantId}
                    onCheckedChange={(enabled) => toggle(id, enabled)}
                  />
                </li>
              );
            })}
          </ul>
        </EmailSectionCard>

        <EmailSectionCard title={t("emailSuper.templates.preview_title")}>
          {!hasPreview ? (
            <p className="rounded-[var(--radius-card)] border border-dashed border-[var(--color-border-subtle)] p-6 text-center text-sm text-muted-foreground">
              {t("emailSuper.templates.preview_unavailable")}
            </p>
          ) : (
            <div className="flex min-w-0 flex-col gap-3">
              {!granted ? (
                <p className="rounded-lg bg-[var(--color-field)] px-3 py-2 text-xs text-muted-foreground">
                  {t("emailSuper.templates.preview_not_granted_hint")}
                </p>
              ) : null}
              {previewSubject ? (
                <div className="min-w-0">
                  <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
                    {t("emailSuper.templates.subject")}
                  </p>
                  <p className="break-words text-sm font-medium text-foreground">{previewSubject}</p>
                </div>
              ) : null}
              {previewHtml ? (
                <iframe
                  title={t(NAME_KEY[activePreview])}
                  sandbox=""
                  srcDoc={previewHtml}
                  className="h-[480px] w-full min-w-0 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-white"
                />
              ) : (
                <pre className="max-h-[480px] min-w-0 overflow-auto whitespace-pre-wrap break-words rounded-[var(--radius-card)] bg-[var(--color-field)] p-4 text-sm text-foreground">
                  {previewText}
                </pre>
              )}
            </div>
          )}
        </EmailSectionCard>
      </div>
    </div>
  );
}
