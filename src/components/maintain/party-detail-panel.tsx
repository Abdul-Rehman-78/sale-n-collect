"use client";

import { PartyEmailsField } from "@/components/maintain/party-emails-field";
import { partyEmailList, splitPartyEmails } from "@/lib/party-emails";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, Check, ChevronDown, Loader2, Trash2 } from "lucide-react";
import { updateParty } from "@/actions/parties";
import { NtnInput } from "@/components/ntn-input";
import { Button } from "@/components/ui/button";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PartyAvatar } from "@/components/collections/party-avatar";
import {
  PartySegmented,
  RegistrationPill,
  type PartyCollectionsSummary,
} from "@/components/maintain/party-workspace-shared";
import { formatCnicInputAsYouType, formatStrnInputAsYouType, partyTaxDisplay, pkr } from "@/lib/format";
import { formatPhoneInputAsYouType } from "@/lib/phone";
import { partyPhoneLengthIssue } from "@/lib/phone-pk";
import { PARTY_ISSUE_LONG, partyIssues } from "@/lib/party-readiness";
import { PK_PROVINCE_OPTIONS } from "@/lib/pk-provinces";
import { partySchema } from "@/lib/validations/party";
import { cn } from "@/lib/utils";

type Draft = {
  name: string;
  nameUr: string;
  contactName: string;
  houseNo: string;
  monthlyRent: string;
  meterNo: string;
  ntn: string;
  cnic: string;
  strn: string;
  registrationType: "Registered" | "Unregistered";
  province: string;
  phone: string;
  /** Primary address first, then the extras. */
  emails: string[];
  address: string;
};

type SaveState = "idle" | "dirty" | "saving" | "saved" | "error";

const AUTOSAVE_MS = 800;

function text(row: Record<string, unknown>, key: string) {
  const value = row[key];
  return value == null ? "" : String(value);
}

function rentText(row: Record<string, unknown>) {
  const raw = row.monthlyRent;
  if (raw === null || raw === undefined || raw === "") return "";
  const n = typeof raw === "number" ? raw : Number(String(raw).replace(/,/g, "").trim());
  return Number.isFinite(n) && n > 0 ? String(n) : "";
}

function sanitizeRentInput(raw: string) {
  const cleaned = raw.replace(/[^0-9.]/g, "");
  const dotIdx = cleaned.indexOf(".");
  if (dotIdx === -1) return cleaned;
  return `${cleaned.slice(0, dotIdx)}.${cleaned.slice(dotIdx + 1).replace(/\./g, "").slice(0, 2)}`;
}

function draftFromRow(row: Record<string, unknown>): Draft {
  return {
    name: text(row, "name"),
    nameUr: text(row, "nameUr"),
    contactName: text(row, "contactName"),
    houseNo: text(row, "houseNo"),
    monthlyRent: rentText(row),
    meterNo: text(row, "meterNo"),
    ntn: partyTaxDisplay("ntn", text(row, "ntn")),
    cnic: partyTaxDisplay("cnic", text(row, "cnic")),
    strn: partyTaxDisplay("strn", text(row, "strn")),
    registrationType: text(row, "registrationType") === "Unregistered" ? "Unregistered" : "Registered",
    province: text(row, "province"),
    phone: text(row, "phone"),
    emails: partyEmailList({ email: text(row, "email"), additionalEmails: Array.isArray(row.additionalEmails) ? (row.additionalEmails as string[]) : [] }),
    address: text(row, "address"),
  };
}

const LABEL = "text-muted-foreground flex flex-col gap-1.5 text-xs font-semibold tracking-wide";
const CONTROL =
  "h-11 rounded-xl text-sm font-normal tracking-normal text-foreground placeholder:font-normal placeholder:text-muted-foreground/55";

/**
 * Side panel for the selected client or vendor. Fields edit in place and save a moment after typing stops,
 * with a live FBR-readiness checklist beside them. Mounted with a key per record so each one starts clean.
 */
export function PartyDetailPanel({
  row,
  kind,
  label,
  canEdit,
  canDelete,
  onDelete,
  collectionsSummary,
  canViewCollections = false,
  rentalBillEnabled = false,
}: {
  row: Record<string, unknown>;
  kind: "customer" | "vendor";
  label: string;
  canEdit: boolean;
  canDelete: boolean;
  onDelete: () => void;
  collectionsSummary?: PartyCollectionsSummary;
  canViewCollections?: boolean;
  rentalBillEnabled?: boolean;
  utilityBillEnabled?: boolean;
}) {
  const showRentalFields = kind === "customer" && rentalBillEnabled;
  const showMeterField = kind === "customer";
  const router = useRouter();
  const id = String(row.id);
  const [draft, setDraft] = useState<Draft>(() => draftFromRow(row));
  const [state, setState] = useState<SaveState>("idle");
  const [error, setError] = useState("");
  const [moreOpen, setMoreOpen] = useState(
    () => Boolean(text(row, "nameUr") || text(row, "cnic") || text(row, "strn")),
  );
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(draft);
  const dirty = useRef(false);

  const save = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (!dirty.current) return;
    const { houseNo, monthlyRent, emails, meterNo, ...baseDraft } = latest.current;
    const input = {
      kind,
      ...baseDraft,
      ...splitPartyEmails(emails),
      ...(showRentalFields
        ? {
            houseNo,
            monthlyRent: monthlyRent.trim() === "" ? null : monthlyRent,
          }
        : {}),
      ...(showMeterField ? { meterNo } : {}),
    };
    const parsed = partySchema.safeParse(input);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || "Please check the form fields.");
      setState("error");
      return;
    }
    dirty.current = false;
    setState("saving");
    const result = await updateParty(id, input);
    if (!result.ok) {
      dirty.current = true;
      setError(result.message);
      setState("error");
      toast.error(result.message);
      return;
    }
    setError("");
    setState("saved");
    router.refresh();
  }, [id, kind, router, showRentalFields, showMeterField]);

  // Switching to another record unmounts this panel; keep what was typed.
  useEffect(() => {
    return () => {
      if (dirty.current) void save();
    };
  }, [save]);

  function change<K extends keyof Draft>(key: K, value: Draft[K]) {
    const next = { ...latest.current, [key]: value };
    latest.current = next;
    setDraft(next);
    dirty.current = true;
    setState("dirty");
    setError("");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void save(), AUTOSAVE_MS);
  }

  const issues = partyIssues(draft);
  const ntnOk = !issues.includes("ntn-missing") && !issues.includes("ntn-format");
  const checks = [
    { label: draft.registrationType === "Registered" ? "NTN valid" : "NTN (optional)", ok: ntnOk },
    { label: "Registration type", ok: true },
    { label: "Province", ok: !issues.includes("province") },
    { label: "Address", ok: !issues.includes("address") },
  ];
  const okCount = checks.filter((check) => check.ok).length;
  const ntnHint = ntnOk
    ? draft.ntn
      ? "NTN format looks good"
      : draft.registrationType === "Unregistered"
        ? "No NTN needed for unregistered"
        : "CNIC on file"
    : PARTY_ISSUE_LONG[issues.includes("ntn-missing") ? "ntn-missing" : "ntn-format"];
  const phoneError = partyPhoneLengthIssue(draft.phone);
  const disabled = !canEdit;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-3.5">
        <span className="inline-flex shrink-0">
          <PartyAvatar name={draft.name} phone={draft.phone} className="size-14" />
        </span>
        <div className="flex min-w-0 flex-col gap-1.5">
          <h2 className="text-xl leading-tight font-bold tracking-tight [overflow-wrap:anywhere]">
            {draft.name || "Unnamed"}
          </h2>
          <RegistrationPill type={draft.registrationType} />
        </div>
      </div>

      <div className="flex flex-col gap-2.5 rounded-[18px] bg-muted/50 p-4">
        <div className="flex items-center justify-between">
          <span className="text-[13px] font-semibold">{label === "Vendors" ? "Complete" : "FBR-ready"}</span>
          <span className="text-muted-foreground text-[13px] font-semibold tabular-nums">{okCount} of 4</span>
        </div>
        {checks.map((check) => (
          <div key={check.label} className="flex items-center gap-2.5 text-[13px]">
            <span
              className={cn(
                "inline-flex size-5 items-center justify-center rounded-full",
                check.ok
                  ? "bg-[#e0f0e6] text-[#115c3a] dark:bg-[#1f3d30] dark:text-[#cdebd6]"
                  : "bg-[#fde3de] text-[#9a2b1d] dark:bg-[#4a2420] dark:text-[#f6c9c1]",
              )}
            >
              {check.ok ? <Check className="size-3" aria-hidden /> : <AlertTriangle className="size-3" aria-hidden />}
            </span>
            <span className="font-medium">{check.label}</span>
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-3.5">
        <label className={LABEL}>
          Name
          <Input
            className={CONTROL}
            value={draft.name}
            disabled={disabled}
            autoComplete="off"
            onChange={(event) => change("name", event.target.value)}
          />
        </label>
        <label className={LABEL}>
          Contact reference
          <Input
            className={CONTROL}
            value={draft.contactName}
            disabled={disabled}
            autoComplete="off"
            placeholder="e.g. Mr. ABC"
            onChange={(event) => change("contactName", event.target.value)}
          />
        </label>
        {showRentalFields ? (
          <div className="grid grid-cols-2 gap-3">
            <label className={LABEL}>
              Property number
              <Input
                data-ltr
                className={CONTROL}
                value={draft.houseNo}
                disabled={disabled}
                autoComplete="off"
                placeholder="e.g. C63"
                maxLength={100}
                onChange={(event) => change("houseNo", event.target.value)}
              />
            </label>
            <label className={LABEL}>
              Monthly rent
              <Input
                data-ltr
                className={cn(CONTROL, "invoice-amount-ltr tabular-nums")}
                value={draft.monthlyRent}
                disabled={disabled}
                inputMode="decimal"
                autoComplete="off"
                placeholder="e.g. 125000"
                onChange={(event) => change("monthlyRent", sanitizeRentInput(event.target.value))}
              />
            </label>
          </div>
        ) : null}
        {showMeterField ? (
          <label className={LABEL}>
            Meter No. / Type
            <Input
              data-ltr
              className={CONTROL}
              value={draft.meterNo}
              disabled={disabled}
              autoComplete="off"
              placeholder="e.g. 201803163405 ,3/P"
              maxLength={100}
              onChange={(event) => change("meterNo", event.target.value)}
            />
          </label>
        ) : null}
        <div className={LABEL}>
          Registration
          <PartySegmented
            ariaLabel="Registration type"
            value={draft.registrationType}
            disabled={disabled}
            className="w-full"
            buttonClassName="flex-1"
            options={[
              { value: "Registered", label: "Registered" },
              { value: "Unregistered", label: "Unregistered" },
            ]}
            onChange={(value) => change("registrationType", value as Draft["registrationType"])}
          />
        </div>
        <label className={LABEL}>
          NTN
          <NtnInput
            data-ltr
            className={cn(CONTROL, "invoice-amount-ltr tabular-nums")}
            value={draft.ntn}
            disabled={disabled}
            placeholder="1234567-8"
            autoComplete="off"
            onValueChange={(value) => change("ntn", value)}
          />
        </label>
        <p className={cn("-mt-1.5 text-xs font-medium", ntnOk ? "text-[#115c3a] dark:text-[#cdebd6]" : "text-destructive")}>
          {ntnHint}
        </p>
        <div className="grid grid-cols-2 gap-3">
          <div className={LABEL}>
            Province
            <ErpDropdown
              className="h-11 min-h-11 rounded-xl text-sm font-normal tracking-normal text-foreground"
              value={draft.province}
              disabled={disabled}
              aria-label="Province"
              placeholder="Select"
              minMenuWidth={260}
              matchTriggerWidth
              options={PK_PROVINCE_OPTIONS}
              onChange={(value) => change("province", value)}
            />
          </div>
          <label className={LABEL}>
            Phone
            <Input
              data-ltr
              className={cn(CONTROL, "invoice-amount-ltr tabular-nums")}
              value={draft.phone}
              disabled={disabled}
              placeholder="03001234567"
              inputMode="tel"
              autoComplete="off"
              aria-invalid={Boolean(phoneError)}
              onChange={(event) => change("phone", formatPhoneInputAsYouType(event.target.value))}
            />
          </label>
        </div>
        {phoneError ? <p className="text-destructive -mt-1.5 text-xs">{phoneError}</p> : null}
        <PartyEmailsField value={draft.emails} disabled={disabled} onChange={(next) => change("emails", next)} />
        <label className={LABEL}>
          Address
          <Textarea
            rows={3}
            value={draft.address}
            disabled={disabled}
            className="min-h-20 resize-y rounded-xl text-sm leading-snug font-normal tracking-normal text-foreground placeholder:font-normal placeholder:text-muted-foreground/55"
            onChange={(event) => change("address", event.target.value)}
          />
        </label>

        <button
          type="button"
          aria-expanded={moreOpen}
          onClick={() => setMoreOpen((open) => !open)}
          className="text-muted-foreground hover:text-foreground flex min-h-9 w-fit cursor-pointer items-center gap-1.5 text-xs font-semibold"
        >
          <ChevronDown className={cn("size-3.5 transition-transform", moreOpen && "rotate-180")} aria-hidden />
          {moreOpen ? "Hide" : "More details"} · Urdu name, CNIC, STRN
        </button>
        {moreOpen ? (
          <div className="flex flex-col gap-3.5">
            <label className={LABEL}>
              Urdu name
              <Input
                dir="auto"
                className={CONTROL}
                value={draft.nameUr}
                disabled={disabled}
                autoComplete="off"
                onChange={(event) => change("nameUr", event.target.value)}
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className={LABEL}>
                CNIC
                <Input
                  data-ltr
                  className={cn(CONTROL, "invoice-amount-ltr tabular-nums")}
                  value={draft.cnic}
                  disabled={disabled}
                  inputMode="numeric"
                  maxLength={15}
                  autoComplete="off"
                  onChange={(event) => change("cnic", formatCnicInputAsYouType(event.target.value))}
                />
              </label>
              <label className={LABEL}>
                STRN
                <Input
                  data-ltr
                  className={cn(CONTROL, "invoice-amount-ltr tabular-nums")}
                  value={draft.strn}
                  disabled={disabled}
                  inputMode="numeric"
                  maxLength={17}
                  autoComplete="off"
                  onChange={(event) => change("strn", formatStrnInputAsYouType(event.target.value))}
                />
              </label>
            </div>
          </div>
        ) : null}
      </div>

      {kind === "customer" && canViewCollections && collectionsSummary && collectionsSummary.totalCount > 0 ? (
        <div className="flex flex-col gap-2.5 rounded-[18px] border bg-[var(--color-field)] p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-semibold">Collections</span>
            <span className="text-muted-foreground text-xs font-medium tabular-nums">
              {collectionsSummary.totalCount}{" "}
              {collectionsSummary.totalCount === 1 ? "receivable" : "receivables"}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <p className="text-muted-foreground">Open ({collectionsSummary.openCount})</p>
              <p className="mt-0.5 text-sm font-semibold tabular-nums">
                {pkr(collectionsSummary.openOutstanding)}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">Collected</p>
              <p className="mt-0.5 text-sm font-semibold tabular-nums">
                {pkr(collectionsSummary.collectedTotal)}
              </p>
            </div>
          </div>
          <Link
            href={`/collections/receivables?partyId=${encodeURIComponent(id)}&open=0`}
            className="mt-0.5 inline-flex w-fit items-center gap-1 text-xs font-semibold text-[#115c3a] underline-offset-4 hover:underline dark:text-[#cdebd6]"
          >
            View in Pending Cash List →
          </Link>
        </div>
      ) : null}

      <div className="flex items-center justify-between gap-3 border-t pt-4">
        <span
          role="status"
          aria-live="polite"
          className={cn(
            "inline-flex min-w-0 items-center gap-1.5 text-[13px] font-semibold",
            state === "error" ? "text-destructive" : "text-[#115c3a] dark:text-[#cdebd6]",
            state === "idle" && "text-muted-foreground",
          )}
        >
          {state === "saving" ? (
            <Loader2 className="size-3.5 shrink-0 animate-spin" aria-hidden />
          ) : state === "error" ? (
            <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
          ) : (
            <Check className="size-3.5 shrink-0" aria-hidden />
          )}
          <span className="min-w-0">
            {state === "saving"
              ? "Saving…"
              : state === "error"
                ? error
                : state === "dirty"
                  ? "Saving soon…"
                  : state === "saved"
                    ? "Saved"
                    : canEdit
                      ? "Changes save as you type"
                      : "View only"}
          </span>
        </span>
        {canDelete ? (
          <Button
            type="button"
            variant="outline"
            onClick={onDelete}
            className="text-destructive hover:text-destructive h-10 shrink-0 gap-2 rounded-xl"
          >
            <Trash2 className="size-4" aria-hidden />
            Delete
          </Button>
        ) : null}
      </div>
    </div>
  );
}
