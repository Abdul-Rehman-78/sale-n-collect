"use client";

import { useState, useTransition } from "react";
import { useLoadingRouter as useRouter } from "@/components/loading/loading-provider";
import { toast } from "sonner";
import { ArrowRight, Building2, Check, PlusIcon } from "lucide-react";
import { createCompany, type CreateCompanyResult } from "@/actions/platform";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormDropdown } from "@/components/ui/dropdown-01";
import {
  ERP_FORM_CHOICE_OFF,
  ERP_FORM_CHOICE_ON,
  ERP_FORM_FIELD,
  ERP_FORM_FOCUS_RING,
  ERP_FORM_OUTLINE_BTN,
  ERP_FORM_PRIMARY_BTN,
  ErpFormDialog,
  ErpFormField,
  ErpFormSummaryRow,
} from "@/components/ui/erp-form-dialog";
import { ErpAsideBubble, ErpAsideIdentity, ErpAsideSection } from "@/components/ui/erp-dialog-aside";
import { PK_PROVINCE_OPTIONS } from "@/lib/pk-provinces";
import { formatPhoneInputAsYouType } from "@/lib/phone";
import { NtnInput } from "@/components/ntn-input";
import { cn } from "@/lib/utils";

const BUTTON_PRESS = "h-10 min-h-10 active:scale-[0.96] transition-transform";
const FORM_ID = "company-create-form";

type Created = Extract<CreateCompanyResult, { ok: true }>;

export function CompanyCreateForm({ triggerClassName }: { triggerClassName?: string } = {}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [ntn, setNtn] = useState("");
  const [strn, setStrn] = useState("");
  const [province, setProvince] = useState("Punjab");
  const [address, setAddress] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [active, setActive] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<Created | null>(null);
  const [pending, start] = useTransition();

  function resetFormState() {
    setName("");
    setNtn("");
    setStrn("");
    setProvince("Punjab");
    setAddress("");
    setEmail("");
    setPhone("");
    setActive(true);
    setError(null);
    setCreated(null);
  }

  function handleOpenChange(next: boolean) {
    if (pending) return;
    setOpen(next);
    if (!next) resetFormState();
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    start(async () => {
      const result = await createCompany({
        name,
        ntn,
        strn,
        address,
        province,
        email,
        phone,
        active,
      });

      if (!result.ok) {
        setError(result.message);
        return;
      }

      setCreated(result);
      toast.success("Company created");
      router.refresh({ feedback: "silent" });
    });
  }

  function goToFirstAdmin() {
    if (!created) return;
    const target = `/superadmin/companies/${encodeURIComponent(created.tenantId)}?tab=access&invite=1`;
    setOpen(false);
    resetFormState();
    router.push(target);
  }

  const asideName = created?.companyName || name.trim();

  const aside = (
    <>
      <ErpAsideIdentity
        name={asideName || "New company"}
        sub={ntn ? `NTN ${ntn}` : "Set up a new tenant"}
        avatar={
          <ErpAsideBubble>
            <Building2 className="size-5" strokeWidth={2} aria-hidden="true" />
          </ErpAsideBubble>
        }
      />
      <ErpAsideSection>
        <div className="divide-y divide-white/15 rounded-2xl bg-white/10 px-4">
          <ErpFormSummaryRow label="Province" value={province} />
          <ErpFormSummaryRow label="Status" value={created ? (created.active ? "Active" : "Inactive") : active ? "Active" : "Inactive"} />
        </div>
      </ErpAsideSection>
    </>
  );

  return (
    <>
      {triggerClassName ? (
        <button type="button" className={triggerClassName} onClick={() => setOpen(true)}>
          New company
          <PlusIcon className="size-[18px] text-white dark:text-black" strokeWidth={2.4} aria-hidden />
        </button>
      ) : (
        <Button type="button" className={BUTTON_PRESS} onClick={() => setOpen(true)}>
          New company
        </Button>
      )}

      <ErpFormDialog
        open={open}
        onOpenChange={handleOpenChange}
        title={created ? "Company created" : "New company"}
        description="Create a company."
        aside={aside}
        size="lg"
        busy={pending}
        busyLabel="Creating…"
        submitLabel="Create company"
        submitFormId={created ? undefined : FORM_ID}
        footer={
          created ? (
            <>
              <Button type="button" variant="outline" className={ERP_FORM_OUTLINE_BTN} onClick={() => handleOpenChange(false)}>
                Later
              </Button>
              <Button type="button" className={ERP_FORM_PRIMARY_BTN} onClick={goToFirstAdmin}>
                Create first admin
                <ArrowRight className="size-[18px]" strokeWidth={2.4} aria-hidden="true" />
              </Button>
            </>
          ) : undefined
        }
      >
        {created ? (
          <div className="flex items-start gap-3.5">
            <span className="grid size-11 shrink-0 place-items-center rounded-full bg-[var(--color-lime)] text-[#1d2b24]">
              <Check className="size-5" strokeWidth={2.6} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-base font-semibold">Next: add the first admin</p>
              <p className="mt-1 text-sm text-pretty text-muted-foreground">
                {created.active
                  ? "Invite them from Team & access to get this company started."
                  : "Invite them from Team & access. They can sign in once you activate the company."}
              </p>
            </div>
          </div>
        ) : (
          <form id={FORM_ID} onSubmit={onSubmit} className="flex flex-col gap-5" noValidate>
            {error ? (
              <div role="alert" className="rounded-[14px] border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
                {error}
              </div>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <ErpFormField label="Company name" htmlFor="company-name" required>
                <Input id="company-name" value={name} onChange={(e) => setName(e.target.value)} required disabled={pending} className={ERP_FORM_FIELD} autoFocus />
              </ErpFormField>
              <ErpFormField label="NTN" htmlFor="company-ntn" required>
                <NtnInput
                  id="company-ntn"
                  value={ntn}
                  onValueChange={setNtn}
                  placeholder="1234567-8"
                  required
                  disabled={pending}
                  className={cn(ERP_FORM_FIELD, "tabular-nums")}
                />
              </ErpFormField>
              <ErpFormField label="STRN" htmlFor="company-strn" optional>
                <Input
                  id="company-strn"
                  value={strn}
                  onChange={(e) => setStrn(e.target.value.replace(/[^\d]/g, "").slice(0, 13))}
                  inputMode="numeric"
                  placeholder="13 digits"
                  disabled={pending}
                  className={cn(ERP_FORM_FIELD, "tabular-nums")}
                />
              </ErpFormField>
              <ErpFormField label="Province" htmlFor="company-province" required>
                <FormDropdown
                  id="company-province"
                  value={province}
                  onChange={setProvince}
                  options={PK_PROVINCE_OPTIONS}
                  aria-label="Province"
                  size="lg"
                  disabled={pending}
                  className="h-12 rounded-[14px] border border-border bg-[var(--color-field)] text-[15px] font-medium"
                />
              </ErpFormField>
              <ErpFormField label="Business address" htmlFor="company-address" required className="sm:col-span-2">
                <Input id="company-address" value={address} onChange={(e) => setAddress(e.target.value)} required disabled={pending} className={ERP_FORM_FIELD} />
              </ErpFormField>
              <ErpFormField label="Company email" htmlFor="company-email" optional>
                <Input id="company-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} disabled={pending} className={ERP_FORM_FIELD} />
              </ErpFormField>
              <ErpFormField label="Phone" htmlFor="company-phone" optional>
                <Input
                  id="company-phone"
                  inputMode="tel"
                  value={phone}
                  onChange={(e) => setPhone(formatPhoneInputAsYouType(e.target.value))}
                  disabled={pending}
                  className={ERP_FORM_FIELD}
                />
              </ErpFormField>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={active}
              disabled={pending}
              onClick={() => setActive((v) => !v)}
              className={cn(
                "flex min-h-14 items-center gap-3 rounded-[14px] border px-4 py-3 text-left transition-colors",
                ERP_FORM_FOCUS_RING,
                active ? ERP_FORM_CHOICE_ON : ERP_FORM_CHOICE_OFF,
              )}
            >
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">Active company</span>
                <span className="block text-xs text-muted-foreground">Inactive blocks sign-in for all users.</span>
              </span>
              <span
                aria-hidden="true"
                className={cn(
                  "grid size-5 shrink-0 place-items-center rounded-full border-2",
                  active ? "border-[var(--color-forest)] bg-[var(--color-forest)] text-[var(--color-on-forest)]" : "border-[#8c938c]",
                )}
              >
                {active ? <Check className="size-3" strokeWidth={3} /> : null}
              </span>
            </button>
          </form>
        )}
      </ErpFormDialog>
    </>
  );
}
