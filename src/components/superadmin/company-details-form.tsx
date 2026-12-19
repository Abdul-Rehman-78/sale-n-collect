"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { CalendarDays, Pencil, ShieldCheck, Trash2 } from "lucide-react";
import { useLoadingRouter as useRouter } from "@/components/loading/loading-provider";
import { toast } from "sonner";
import { updateCompanyProfile } from "@/actions/superadmin-company-profile";
import { updateSuperadminCompanyOps } from "@/actions/superadmin-company-ops";
import { setCompanyActive } from "@/actions/platform";
import { DeleteCompanyAccountDialog } from "@/components/superadmin/delete-company-account-dialog";
import {
  daysUntilNextPayment,
  type BillingCycle,
  type CompanyFbrPhase,
  type CompanyOpsRecord,
  type CompanyRowFbrTone,
} from "@/lib/superadmin-company-ops";
import { DatePickerField } from "@/components/date-picker-field";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Field, FieldLabel } from "@/components/ui/field";
import { FormDropdown } from "@/components/ui/dropdown-01";
import { normalizeNtn } from "@/lib/format";
import { NtnInput } from "@/components/ntn-input";
import { PK_PROVINCE_OPTIONS } from "@/lib/pk-provinces";
import { formatPhoneInputAsYouType } from "@/lib/phone";
import { cn } from "@/lib/utils";

function ntnKey(ntn: string) {
  const trimmed = ntn.trim();
  if (!trimmed) return "";
  return normalizeNtn(trimmed).replace(/-/g, "");
}

type CompanyProfile = {
  name: string;
  ntn: string;
  strn: string;
  address: string;
  province: string;
  email: string;
  phone: string;
  active: boolean;
};

const CARD = "rounded-[var(--radius-card)] bg-card p-5 sm:p-6";
const SECTION_LABEL =
  "text-xs font-bold uppercase tracking-[0.06em] text-muted-foreground";

function formatDay(iso: string | null): string | null {
  if (!iso?.trim()) return null;
  const date = new Date(`${iso.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function nextDueDate(lastPaidAt: string, cycle: BillingCycle): string | null {
  if (!lastPaidAt.trim()) return null;
  const date = new Date(`${lastPaidAt.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(date.getTime())) return null;
  if (cycle === "yearly") date.setFullYear(date.getFullYear() + 1);
  else date.setMonth(date.getMonth() + 1);
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function daysSince(iso: string | null): number | null {
  if (!iso?.trim()) return null;
  const date = new Date(`${iso.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(date.getTime())) return null;
  return Math.max(0, Math.floor((Date.now() - date.getTime()) / 86_400_000));
}

function paymentCountdown(days: number | null, cycle: BillingCycle) {
  if (days == null) return "Add a last payment date";
  if (days >= 0)
    return `${days} day${days === 1 ? "" : "s"} until next ${cycle} payment`;
  return `${Math.abs(days)} day${Math.abs(days) === 1 ? "" : "s"} overdue`;
}

function GlanceTile({
  label,
  value,
  hint,
  tone = "field",
}: {
  label: string;
  value: string;
  hint: string;
  tone?: "field" | "lime" | "warning" | "danger";
}) {
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col gap-1.5 rounded-[18px] px-4 py-3.5 sm:px-[18px] sm:py-4",
        tone === "field" && "bg-card",
        tone === "lime" && "bg-[var(--color-success-tint)]",
        tone === "warning" && "bg-[var(--color-warning-tint)]",
        tone === "danger" && "bg-[var(--color-danger-tint)]",
      )}
    >
      <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-muted-foreground sm:text-xs">
        {label}
      </span>
      <span className="truncate text-lg font-bold tracking-tight sm:text-xl">
        {value}
      </span>
      <span className="text-pretty text-[13px] text-muted-foreground">
        {hint}
      </span>
    </div>
  );
}

function ReadValue({
  label,
  value,
  optional,
}: {
  label: string;
  value: string;
  optional?: boolean;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="text-[13px] text-muted-foreground">
        {label}
        {optional ? " (optional)" : ""}
      </span>
      {value.trim() ? (
        <span className="break-words text-base font-medium leading-snug">
          {value}
        </span>
      ) : (
        <span className="text-[15px] italic text-muted-foreground">
          Not added
        </span>
      )}
    </div>
  );
}

function fbrCopy(phase: CompanyFbrPhase) {
  switch (phase) {
    case "live":
      return {
        value: "Live",
        hint: "Production token saved",
        body: "Live on production. Invoices fiscalize against PRAL; sandbox testing is complete.",
      };
    case "sandbox_done":
      return {
        value: "Sandbox done",
        hint: "Ready for production token",
        body: "Sandbox testing is complete. Add the production token to go live.",
      };
    case "sandbox_in_progress":
      return {
        value: "Under process",
        hint: "Sandbox testing underway",
        body: "Sandbox testing is underway. Finish the assigned scenarios in the FBR tab.",
      };
    default:
      return {
        value: "Not started",
        hint: "No FBR tokens saved",
        body: "No FBR tokens saved yet. Add sandbox tokens in the FBR tab to start testing.",
      };
  }
}

export function CompanyDetailsForm({
  tenantId,
  company,
  fbrTokenSaved,
  fbrPhase,
  fbrRowTone,
  ops,
  daysToNextPayment,
}: {
  tenantId: string;
  company: CompanyProfile;
  fbrTokenSaved: boolean;
  fbrPhase: CompanyFbrPhase;
  fbrRowTone: CompanyRowFbrTone;
  ops: CompanyOpsRecord;
  daysToNextPayment: number | null;
}) {
  const router = useRouter();
  const [savePending, startSave] = useTransition();
  const [applyingActive, setApplyingActive] = useState(false);

  const initialNtnKey = useMemo(() => ntnKey(company.ntn), [company.ntn]);
  const baseNtn = company.ntn ? normalizeNtn(company.ntn) : "";
  const baseProvince = company.province || "Sindh";

  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(company.name);
  const [ntn, setNtn] = useState(baseNtn);
  const [strn, setStrn] = useState(company.strn);
  const [address, setAddress] = useState(company.address);
  const [province, setProvince] = useState(baseProvince);
  const [email, setEmail] = useState(company.email);
  const [phone, setPhone] = useState(company.phone);
  const [active, setActive] = useState(company.active);
  const [acknowledgeNtnChange, setAcknowledgeNtnChange] = useState(false);

  const [onboardedAt, setOnboardedAt] = useState(ops.onboardedAt ?? "");
  const [amountPaid, setAmountPaid] = useState(
    ops.amountPaid != null ? String(ops.amountPaid) : "",
  );
  const [lastPaidAt, setLastPaidAt] = useState(ops.lastPaidAt ?? "");
  const [billingCycle, setBillingCycle] = useState<BillingCycle>(
    ops.billingCycle,
  );
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [activeConfirm, setActiveConfirm] = useState<boolean | null>(null);
  const activeLock = useRef(false);

  const baseAmount = ops.amountPaid != null ? String(ops.amountPaid) : "";

  useEffect(() => {
    setOnboardedAt(ops.onboardedAt ?? "");
    setAmountPaid(ops.amountPaid != null ? String(ops.amountPaid) : "");
    setLastPaidAt(ops.lastPaidAt ?? "");
    setBillingCycle(ops.billingCycle);
  }, [ops.onboardedAt, ops.amountPaid, ops.lastPaidAt, ops.billingCycle]);

  const ntnChangedWithToken =
    fbrTokenSaved && Boolean(initialNtnKey) && ntnKey(ntn) !== initialNtnKey;

  const profileDirty =
    name !== company.name ||
    ntn !== baseNtn ||
    strn !== company.strn ||
    address !== company.address ||
    province !== baseProvince ||
    email !== company.email ||
    phone !== company.phone;
  const opsDirty =
    onboardedAt !== (ops.onboardedAt ?? "") ||
    amountPaid !== baseAmount ||
    lastPaidAt !== (ops.lastPaidAt ?? "") ||
    billingCycle !== ops.billingCycle;
  const dirty = profileDirty || opsDirty;
  const pending = savePending || applyingActive;

  function resetAll() {
    setName(company.name);
    setNtn(baseNtn);
    setStrn(company.strn);
    setAddress(company.address);
    setProvince(baseProvince);
    setEmail(company.email);
    setPhone(company.phone);
    setAcknowledgeNtnChange(false);
    setOnboardedAt(ops.onboardedAt ?? "");
    setAmountPaid(baseAmount);
    setLastPaidAt(ops.lastPaidAt ?? "");
    setBillingCycle(ops.billingCycle);
    setEditing(false);
  }

  function onSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!dirty) return;

    const parsedAmount =
      amountPaid.trim() === "" ? null : Number(amountPaid.replace(/,/g, ""));
    if (
      opsDirty &&
      parsedAmount !== null &&
      (!Number.isFinite(parsedAmount) || parsedAmount < 0)
    ) {
      toast.error("Amount paid must be a non-negative number.");
      return;
    }
    if (profileDirty && ntnChangedWithToken && !acknowledgeNtnChange) {
      toast.error("Confirm the NTN change to save.");
      return;
    }

    startSave(async () => {
      if (profileDirty) {
        const result = await updateCompanyProfile({
          tenantId,
          name,
          ntn,
          strn,
          address,
          province,
          email,
          phone,
          acknowledgeNtnChange: ntnChangedWithToken
            ? acknowledgeNtnChange
            : undefined,
        });
        if (!result.ok) {
          toast.error(result.message);
          return;
        }
      }
      if (opsDirty) {
        const result = await updateSuperadminCompanyOps({
          tenantId,
          onboardedAt: onboardedAt.trim() || null,
          amountPaid: parsedAmount,
          lastPaidAt: lastPaidAt.trim() || null,
          billingCycle,
        });
        if (!result.ok) {
          toast.error(result.message);
          return;
        }
      }
      toast.success("Changes saved");
      setAcknowledgeNtnChange(false);
      setEditing(false);
      router.refresh({ feedback: "silent" });
    });
  }

  function toggleActive() {
    if (activeLock.current) return;
    setActiveConfirm(!active);
  }

  async function applyActive() {
    if (activeConfirm === null || activeLock.current) return;
    const next = activeConfirm;
    activeLock.current = true;
    setApplyingActive(true);
    try {
      const result = await setCompanyActive(tenantId, next);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success(next ? "Company activated" : "Company deactivated");
      setActive(next);
      router.refresh({ feedback: "silent" });
    } finally {
      activeLock.current = false;
      setApplyingActive(false);
    }
  }

  const unchangedBilling = !opsDirty;
  const liveDays = unchangedBilling
    ? daysToNextPayment
    : daysUntilNextPayment(lastPaidAt || null, billingCycle);
  const dueOn = nextDueDate(lastPaidAt, billingCycle);
  const onboardedLabel = formatDay(onboardedAt);
  const onboardedDays = daysSince(onboardedAt);

  const profileKeys = [
    company.name,
    company.ntn,
    company.strn,
    company.province,
    company.address,
    company.email,
    company.phone,
  ];
  const profileDone = profileKeys.filter((v) => v.trim()).length;
  const requiredDone = [
    company.name,
    company.ntn,
    company.province,
    company.address,
  ].every((v) => v.trim());

  const fbr = fbrCopy(fbrPhase);
  const fbrTone =
    fbrRowTone === "production"
      ? "lime"
      : fbrRowTone === "sandbox"
        ? "warning"
        : fbrPhase === "not_started"
          ? "danger"
          : "field";

  const fieldClass = "min-h-11 md:min-h-10";

  return (
    <>
      <form onSubmit={onSave} className="flex min-w-0 flex-col gap-4">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <GlanceTile
            label="Sign-in"
            value={active ? "Active" : "Switched off"}
            hint={active ? "Users can sign in" : "Users are locked out"}
            tone={active ? "field" : "danger"}
          />
          <GlanceTile
            label="FBR"
            value={fbr.value}
            hint={fbr.hint}
            tone={fbrTone}
          />
          <GlanceTile
            label="Billing"
            value={billingCycle === "yearly" ? "Yearly" : "Monthly"}
            hint={paymentCountdown(liveDays, billingCycle)}
          />
          <GlanceTile
            label="Onboarded"
            value={onboardedLabel ?? "Not set"}
            hint={
              onboardedDays == null
                ? "Set an onboarding date"
                : onboardedDays === 0
                  ? "Today"
                  : `${onboardedDays} day${onboardedDays === 1 ? "" : "s"} ago`
            }
          />
        </div>

        <div className="grid min-w-0 items-stretch gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,24rem)]">
          <section className={cn(CARD, "flex min-w-0 flex-col gap-6 sm:p-7")}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-balance text-lg font-bold tracking-tight sm:text-xl">
                  Company profile
                </h2>
              </div>
              {editing ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={savePending}
                  onClick={resetAll}
                  className="min-h-11 shrink-0 rounded-[14px] px-4 font-semibold md:min-h-10"
                >
                  Cancel
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditing(true)}
                  className="min-h-11 shrink-0 gap-2 rounded-[14px] px-4 font-semibold active:scale-[0.96] transition-transform md:min-h-10"
                >
                  <Pencil className="size-4" aria-hidden />
                  Edit profile
                </Button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-[18px] bg-[var(--color-field)] px-[18px] py-4">
              <div className="flex min-w-[13rem] flex-1 flex-col gap-2">
                <div className="flex justify-between text-[13px]">
                  <span className="font-semibold">Profile completeness</span>
                  <span className="text-muted-foreground">
                    {profileDone} of 7
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-[var(--color-border-subtle)]">
                  <div
                    className="h-full rounded-full bg-[var(--color-forest)] transition-[width] duration-300"
                    style={{ width: `${Math.round((profileDone / 7) * 100)}%` }}
                  />
                </div>
              </div>
              <span
                className={cn(
                  "inline-flex items-center gap-2 text-[13px] font-semibold",
                  requiredDone
                    ? "text-[var(--color-success-ink)]"
                    : "text-[var(--color-warning-ink)]",
                )}
              >
                <ShieldCheck className="size-[18px]" aria-hidden />
                {requiredDone
                  ? "Everything FBR requires is filled in"
                  : "Name, NTN, province and address are required for FBR"}
              </span>
            </div>

            <div className="flex flex-col gap-3.5">
              <h3 className={SECTION_LABEL}>Identity</h3>
              {editing ? (
                <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                  <Field className="sm:col-span-2">
                    <FieldLabel htmlFor="company-name">Company name</FieldLabel>
                    <Input
                      id="company-name"
                      name="name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      required
                      disabled={savePending}
                      className={fieldClass}
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="company-ntn">NTN</FieldLabel>
                    <NtnInput
                      id="company-ntn"
                      name="ntn"
                      value={ntn}
                      onValueChange={(next) => {
                        setNtn(next);
                        if (ntnKey(next) === initialNtnKey)
                          setAcknowledgeNtnChange(false);
                      }}
                      placeholder="1234567-8"
                      required
                      disabled={savePending}
                      className={cn("tabular-nums", fieldClass)}
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="company-strn">
                      STRN (optional)
                    </FieldLabel>
                    <Input
                      id="company-strn"
                      name="strn"
                      inputMode="numeric"
                      value={strn}
                      onChange={(e) => setStrn(e.target.value)}
                      placeholder="13 digits"
                      disabled={savePending}
                      className={fieldClass}
                    />
                  </Field>
                </div>
              ) : (
                <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <ReadValue label="Company name" value={company.name} />
                  </div>
                  <ReadValue
                    label="NTN"
                    value={company.ntn ? normalizeNtn(company.ntn) : ""}
                  />
                  <ReadValue label="STRN" value={company.strn} optional />
                </div>
              )}

              {editing && ntnChangedWithToken ? (
                <label className="flex min-h-11 items-center gap-2 text-sm md:min-h-10">
                  <input
                    type="checkbox"
                    className="size-4 shrink-0"
                    checked={acknowledgeNtnChange}
                    onChange={(e) => setAcknowledgeNtnChange(e.target.checked)}
                    disabled={savePending}
                  />
                  <span className="text-pretty">
                    This company&apos;s FBR token was issued for the current
                    NTN. Save the new NTN anyway.
                  </span>
                </label>
              ) : null}
            </div>

            <div className="h-px bg-[var(--color-border-subtle)]" />

            <div className="flex flex-col gap-3.5">
              <h3 className={SECTION_LABEL}>Location</h3>
              {editing ? (
                <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                  <Field>
                    <FieldLabel htmlFor="company-province">Province</FieldLabel>
                    <FormDropdown
                      id="company-province"
                      value={province}
                      onChange={setProvince}
                      options={PK_PROVINCE_OPTIONS}
                      aria-label="Province"
                    />
                  </Field>
                  <Field className="sm:col-span-2">
                    <FieldLabel htmlFor="company-address">
                      Business address
                    </FieldLabel>
                    <Input
                      id="company-address"
                      name="address"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      required
                      disabled={savePending}
                      className={fieldClass}
                    />
                  </Field>
                </div>
              ) : (
                <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                  <ReadValue label="Province" value={company.province} />
                  <div className="sm:col-span-2">
                    <ReadValue
                      label="Business address"
                      value={company.address}
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="h-px bg-[var(--color-border-subtle)]" />

            <div className="flex flex-col gap-3.5">
              <h3 className={SECTION_LABEL}>Contact</h3>
              {editing ? (
                <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                  <Field>
                    <FieldLabel htmlFor="company-email">
                      Company email (optional)
                    </FieldLabel>
                    <Input
                      id="company-email"
                      name="email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@company.com"
                      disabled={savePending}
                      className={fieldClass}
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="company-phone">
                      Phone (optional)
                    </FieldLabel>
                    <Input
                      id="company-phone"
                      name="phone"
                      inputMode="tel"
                      value={phone}
                      onChange={(e) =>
                        setPhone(formatPhoneInputAsYouType(e.target.value))
                      }
                      disabled={savePending}
                      className={fieldClass}
                    />
                  </Field>
                </div>
              ) : (
                <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                  <ReadValue
                    label="Company email"
                    value={company.email}
                    optional
                  />
                  <ReadValue label="Phone" value={company.phone} optional />
                </div>
              )}
            </div>
          </section>

          <div className="flex min-w-0 flex-col gap-4">
            <section className={cn(CARD, "flex flex-col gap-5")}>
              <div>
                <h2 className="text-balance text-lg font-bold tracking-tight">
                  Billing
                </h2>
              </div>

              <Field className="min-w-0">
                <FieldLabel htmlFor="company-onboarded">Onboarded</FieldLabel>
                <DatePickerField
                  id="company-onboarded"
                  value={onboardedAt}
                  onChange={setOnboardedAt}
                  disabled={savePending}
                  futureYears={1}
                  className={fieldClass}
                />
              </Field>

              <div className="flex flex-col gap-2">
                <span
                  id="company-billing-cycle-label"
                  className="text-sm font-medium"
                >
                  Payment frequency
                </span>
                <div
                  role="group"
                  aria-labelledby="company-billing-cycle-label"
                  className="grid grid-cols-2 gap-1 rounded-2xl bg-[var(--color-field)] p-1"
                >
                  {(["monthly", "yearly"] as const).map((cycle) => {
                    const on = billingCycle === cycle;
                    return (
                      <button
                        key={cycle}
                        type="button"
                        aria-pressed={on}
                        disabled={savePending}
                        onClick={() => setBillingCycle(cycle)}
                        className={cn(
                          "min-h-11 cursor-pointer rounded-xl text-sm font-semibold transition-[background-color,box-shadow,color] duration-150 md:min-h-10",
                          on
                            ? "bg-card text-foreground shadow-[0_1px_3px_rgb(0_0_0/0.14)]"
                            : "text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {cycle === "monthly" ? "Monthly" : "Yearly"}
                      </button>
                    );
                  })}
                </div>
              </div>

              <Field className="min-w-0">
                <FieldLabel htmlFor="company-amount-paid">
                  Amount paid (PKR)
                </FieldLabel>
                <Input
                  id="company-amount-paid"
                  inputMode="decimal"
                  value={amountPaid}
                  onChange={(e) => setAmountPaid(e.target.value)}
                  placeholder="e.g. 120000"
                  disabled={savePending}
                  className={cn("tabular-nums", fieldClass)}
                />
              </Field>

              <Field className="min-w-0">
                <FieldLabel htmlFor="company-last-paid">
                  Last payment date
                </FieldLabel>
                <DatePickerField
                  id="company-last-paid"
                  value={lastPaidAt}
                  onChange={setLastPaidAt}
                  disabled={savePending}
                  futureYears={1}
                  className={fieldClass}
                />
              </Field>

              <div className="flex items-center gap-3 rounded-2xl bg-[var(--color-field)] px-4 py-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-[11px] bg-[var(--color-violet-soft)] text-[var(--color-violet-deep)]">
                  <CalendarDays className="size-[18px]" aria-hidden />
                </span>
                <div className="flex min-w-0 flex-col leading-snug">
                  <span className="text-xs text-muted-foreground">
                    Next due
                  </span>
                  <span className="text-pretty text-[15px] font-semibold">
                    {dueOn ?? "Set a last payment date to calculate"}
                  </span>
                </div>
              </div>
            </section>

            <section className={cn(CARD, "flex flex-1 flex-col justify-center gap-4")}>
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <h2 className="text-balance text-lg font-bold tracking-tight">
                    Sign-in access
                  </h2>
                  {active ? null : (
                    <p className="mt-1 text-pretty text-sm text-muted-foreground">
                      Sign-in is blocked for every user of this company.
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={active}
                  aria-label="Allow sign-in to this company"
                  disabled={pending}
                  onClick={toggleActive}
                  className={cn(
                    "relative h-8 w-14 shrink-0 cursor-pointer rounded-full transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-60",
                    active
                      ? "bg-[var(--color-forest)]"
                      : "bg-[var(--color-ink-3)]",
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      "absolute top-1 size-6 rounded-full bg-white shadow-sm transition-[left] duration-200",
                      active ? "left-7" : "left-1",
                    )}
                  />
                </button>
              </div>
              {!active ? (
                <p className="text-pretty rounded-[14px] bg-[var(--color-danger-tint)] px-3.5 py-3 text-[13px] leading-relaxed text-destructive">
                  Users cannot sign in. Their data is kept, and you can switch
                  access back on at any time.
                </p>
              ) : null}
            </section>
          </div>
        </div>

        <section className="flex flex-wrap items-center justify-between gap-4 rounded-[var(--radius-card)] border border-destructive/25 bg-card px-5 py-5 sm:px-6">
          <div className="min-w-0 flex-[1_1_22rem]">
            <h2 className="text-base font-bold text-destructive">
              Delete company
            </h2>
            <p className="mt-1 text-pretty text-sm text-muted-foreground">
              Permanently removes this company with its users, documents and
              settings. To only block sign-in, switch off Sign-in access above.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => setDeleteOpen(true)}
            className="min-h-11 gap-2 rounded-[14px] border-destructive/40 px-4 font-semibold text-destructive hover:bg-destructive/10 hover:text-destructive md:min-h-10"
          >
            <Trash2 className="size-4" aria-hidden />
            Delete company…
          </Button>
        </section>

        {dirty ? (
          <div
            role="status"
            className="sticky bottom-4 z-20 flex flex-wrap items-center justify-between gap-3 rounded-[20px] bg-foreground py-3 pl-5 pr-3 text-background shadow-[0_12px_32px_rgb(0_0_0/0.28)]"
          >
            <span className="text-sm font-medium">
              You have unsaved changes
            </span>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="ghost"
                disabled={savePending}
                onClick={resetAll}
                className="min-h-11 rounded-[14px] border border-background/30 px-4 font-semibold text-background hover:bg-background/10 hover:text-background md:min-h-10"
              >
                Discard
              </Button>
              <Button
                type="submit"
                disabled={
                  savePending ||
                  (profileDirty && ntnChangedWithToken && !acknowledgeNtnChange)
                }
                className="min-h-11 rounded-[14px] bg-[var(--color-lime)] px-5 font-bold text-[#131313] hover:bg-[var(--color-lime)]/90 active:scale-[0.96] transition-transform md:min-h-10"
              >
                {savePending ? "Saving…" : "Save changes"}
              </Button>
            </div>
          </div>
        ) : null}
      </form>

      <ConfirmDialog
        open={activeConfirm !== null}
        onOpenChange={(open) => {
          if (!open && !activeLock.current) setActiveConfirm(null);
        }}
        title={
          activeConfirm
            ? `Activate ${company.name}?`
            : `Deactivate ${company.name}?`
        }
        description={
          activeConfirm
            ? `Users of ${company.name} will be able to sign in again.`
            : `Users of ${company.name} will be blocked from signing in. Their data is kept.`
        }
        confirmLabel={
          applyingActive
            ? "Updating…"
            : activeConfirm
              ? "Activate"
              : "Deactivate"
        }
        confirmVariant={activeConfirm ? "default" : "destructive"}
        pending={applyingActive}
        onConfirm={applyActive}
      />
      <DeleteCompanyAccountDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        tenantId={tenantId}
        companyName={company.name}
        onDeleted={() => router.push("/superadmin/companies")}
      />
    </>
  );
}
