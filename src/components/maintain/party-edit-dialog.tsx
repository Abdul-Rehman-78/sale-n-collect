"use client";

import { PartyEmailsField } from "@/components/maintain/party-emails-field";
import { partyEmailList, splitPartyEmails } from "@/lib/party-emails";
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, BadgeCheck, Check, ChevronDown, CircleSlash, Trash2 } from "lucide-react";
import { updateParty } from "@/actions/parties";
import { NtnInput } from "@/components/ntn-input";
import { Button } from "@/components/ui/button";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import {
  ERP_FORM_CHOICE_OFF,
  ERP_FORM_CHOICE_ON,
  ERP_FORM_FIELD,
  ERP_FORM_FOCUS_RING,
  ERP_FORM_LABEL,
  ERP_FORM_OUTLINE_BTN,
  ERP_FORM_PRIMARY_BTN,
  ErpFormDialog,
  ErpFormField,
  ErpFormSummaryRow,
} from "@/components/ui/erp-form-dialog";
import {
  ErpAsideDivider,
  ErpAsideFooter,
  ErpAsideIdentity,
  ErpAsideProgress,
  ErpAsideStatus,
  formatAmount,
} from "@/components/ui/erp-dialog-aside";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { PartyCollectionsSummary } from "@/components/maintain/party-workspace-shared";
import { formatCnicInputAsYouType, formatStrnInputAsYouType, partyTaxDisplay, pkr } from "@/lib/format";
import { formatPhoneInputAsYouType } from "@/lib/phone";
import { partyPhoneLengthIssue } from "@/lib/phone-pk";
import { PARTY_ISSUE_LONG, partyIssues } from "@/lib/party-readiness";
import { PK_PROVINCE_OPTIONS } from "@/lib/pk-provinces";
import { partySchema } from "@/lib/validations/party";
import { cn } from "@/lib/utils";

export type EditablePartyRow = Record<string, unknown> & { id: string };

type Props = {
  kind: "customer" | "vendor";
  row: EditablePartyRow | null;
  canEdit?: boolean;
  canDelete?: boolean;
  onDelete?: (row: EditablePartyRow) => void;
  collectionsSummary?: PartyCollectionsSummary;
  canViewCollections?: boolean;
  rentalBillEnabled?: boolean;
  utilityBillEnabled?: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called with the saved record so the list can show it before the server refresh lands. */
  onSaved?: (party: Record<string, unknown> & { id: string }) => void;
};

function text(row: EditablePartyRow, key: string) {
  const value = row[key];
  return value == null ? "" : String(value);
}

function rentText(row: EditablePartyRow | null) {
  if (!row) return "";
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

/**
 * Client / vendor detail and edit modal using the shared `ErpFormDialog` shell
 * (same two-pane forest-aside UI/UX as the Collections "Record payment" modal).
 * Mounted with a key per row so each open starts cleanly from that row's saved values.
 */
export function PartyEditDialog({
  kind,
  row,
  canEdit = true,
  canDelete = false,
  onDelete,
  collectionsSummary,
  canViewCollections = false,
  rentalBillEnabled = false,
  onOpenChange,
  onSaved,
}: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const open = row !== null;
  const showRentalFields = kind === "customer" && rentalBillEnabled;
  // Meter no. is saved on every client, so it is always shown for clients.
  const showMeterField = kind === "customer";
  const noun = kind === "customer" ? "client" : "vendor";
  const nounTitle = kind === "customer" ? "Client" : "Vendor";
  const disabled = !canEdit || pending;

  const [name, setName] = useState(() => (row ? text(row, "name") : ""));
  const [nameUr, setNameUr] = useState(() => (row ? text(row, "nameUr") : ""));
  const [contactName, setContactName] = useState(() => (row ? text(row, "contactName") : ""));
  const [houseNo, setHouseNo] = useState(() => (row ? text(row, "houseNo") : ""));
  const [monthlyRent, setMonthlyRent] = useState(() => rentText(row));
  const [meterNo, setMeterNo] = useState(() => (row ? text(row, "meterNo") : ""));
  const [ntn, setNtn] = useState(() => (row ? partyTaxDisplay("ntn", text(row, "ntn")) : ""));
  const [cnic, setCnic] = useState(() => (row ? partyTaxDisplay("cnic", text(row, "cnic")) : ""));
  const [strn, setStrn] = useState(() => (row ? partyTaxDisplay("strn", text(row, "strn")) : ""));
  const [registrationType, setRegistrationType] = useState<"Registered" | "Unregistered">(() =>
    row && text(row, "registrationType") === "Unregistered" ? "Unregistered" : "Registered",
  );
  const [province, setProvince] = useState(() => (row ? text(row, "province") : ""));
  const [phone, setPhone] = useState(() => (row ? text(row, "phone") : ""));
  const [emails, setEmails] = useState<string[]>(() =>
    row
      ? partyEmailList({
          email: text(row, "email"),
          additionalEmails: Array.isArray(row.additionalEmails) ? (row.additionalEmails as string[]) : [],
        })
      : [],
  );
  const [address, setAddress] = useState(() => (row ? text(row, "address") : ""));
  const [moreOpen, setMoreOpen] = useState(() =>
    Boolean(row && (text(row, "nameUr") || text(row, "cnic") || text(row, "strn"))),
  );

  const phoneError = partyPhoneLengthIssue(phone);

  const issues = partyIssues({ ntn, cnic, registrationType, province, address });
  const ntnOk = !issues.includes("ntn-missing") && !issues.includes("ntn-format");
  const checks = [
    { label: registrationType === "Registered" ? "NTN" : "NTN (opt)", ok: ntnOk },
    { label: "Registration", ok: true },
    { label: "Province", ok: !issues.includes("province") },
    { label: "Address", ok: !issues.includes("address") },
  ];
  const okCount = checks.filter((check) => check.ok).length;
  const ntnHint = ntnOk
    ? ntn
      ? "NTN format looks good"
      : registrationType === "Unregistered"
        ? "No NTN needed for unregistered"
        : "CNIC on file"
    : PARTY_ISSUE_LONG[issues.includes("ntn-missing") ? "ntn-missing" : "ntn-format"];

  const parsedRent = Number(monthlyRent.replace(/,/g, "").trim());
  const rentDisplay =
    monthlyRent.trim() && Number.isFinite(parsedRent) && parsedRent > 0 ? `PKR ${formatAmount(parsedRent)}` : "—";
  const readyLabel = kind === "customer" ? "FBR-ready" : "Complete";

  function handleSave() {
    if (!row || !canEdit || pending) return;
    const input = {
      kind,
      name,
      nameUr,
      contactName,
      ntn,
      strn,
      cnic,
      registrationType,
      province,
      phone,
      ...splitPartyEmails(emails),
      address,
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
      toast.error(parsed.error.issues[0]?.message || "Please check the form fields.");
      return;
    }
    const id = row.id;
    start(async () => {
      const result = await updateParty(id, input);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success(`${nounTitle} updated`);
      onSaved?.(result.party as unknown as Record<string, unknown> & { id: string });
      onOpenChange(false);
      router.refresh();
    });
  }

  return (
    <ErpFormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={canEdit ? `${nounTitle} details` : nounTitle}
      description={`View and update details for ${name || noun}.`}
      tall
      busy={pending}
      footerStart={
        canDelete && row && onDelete ? (
          <Button
            type="button"
            variant="ghost"
            disabled={pending}
            onClick={() => {
              onOpenChange(false);
              onDelete(row);
            }}
            aria-label={`Delete ${name || noun}`}
            title={`Delete ${noun}`}
            className="text-destructive hover:bg-destructive/10 hover:text-destructive size-11 rounded-[14px] p-0"
          >
            <Trash2 className="size-4" aria-hidden="true" />
          </Button>
        ) : undefined
      }
      footer={
        canEdit ? (
          <>
            <Button
              type="button"
              variant="outline"
              className={ERP_FORM_OUTLINE_BTN}
              onClick={() => onOpenChange(false)}
              disabled={pending}
            >
              Cancel
            </Button>
            <Button
              type="button"
              className={ERP_FORM_PRIMARY_BTN}
              onClick={handleSave}
              disabled={pending || !name.trim()}
            >
              <Check className="size-[18px]" strokeWidth={2.4} aria-hidden="true" />
              {pending ? "Saving…" : "Save changes"}
            </Button>
          </>
        ) : (
          <Button
            type="button"
            variant="outline"
            className={cn(ERP_FORM_OUTLINE_BTN, "max-md:flex-1")}
            onClick={() => onOpenChange(false)}
          >
            Close
          </Button>
        )
      }
      aside={
        <div className="flex min-h-0 flex-1 flex-col gap-5 md:gap-6">
          <ErpAsideIdentity
            name={name.trim() || "Unnamed"}
            phone={phone}
            sub={
              <>
                <span className="block">{registrationType}</span>
                {nameUr.trim() ? (
                  <span dir="auto" className="mt-0.5 block text-white/75">
                    {nameUr.trim()}
                  </span>
                ) : null}
              </>
            }
          />

          {showRentalFields ? (
            <div className="divide-y divide-white/15 rounded-2xl bg-white/10 px-4 py-1.5">
              <ErpFormSummaryRow label="Property no." value={houseNo.trim() || "—"} />
              <ErpFormSummaryRow label="Monthly rent" value={rentDisplay} />
            </div>
          ) : null}

          {showMeterField ? (
            <div className="divide-y divide-white/15 rounded-2xl bg-white/10 px-4 py-1.5">
              <ErpFormSummaryRow label="Meter No. / Type" value={meterNo.trim() || "—"} />
            </div>
          ) : null}

          <div className="divide-y divide-white/15 rounded-2xl bg-white/10 px-4 py-1.5">
            <ErpFormSummaryRow label={!ntn.trim() && cnic.trim() ? "CNIC" : "NTN"} value={ntn.trim() || cnic.trim() || "—"} />
            <ErpFormSummaryRow label="Province" value={province || "—"} />
            <ErpFormSummaryRow label="Phone" value={phone.trim() || "—"} />
          </div>

          {kind === "customer" && canViewCollections && collectionsSummary && collectionsSummary.totalCount > 0 && row ? (
            <div className="flex flex-col gap-2.5 rounded-2xl bg-white/10 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] font-semibold">Collections</span>
                <span className="text-xs tabular-nums text-white/75">
                  {collectionsSummary.totalCount}{" "}
                  {collectionsSummary.totalCount === 1 ? "receivable" : "receivables"}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <p className="text-white/75">Open ({collectionsSummary.openCount})</p>
                  <p className="mt-0.5 text-sm font-semibold tabular-nums">{pkr(collectionsSummary.openOutstanding)}</p>
                </div>
                <div>
                  <p className="text-white/75">Collected</p>
                  <p className="mt-0.5 text-sm font-semibold tabular-nums">{pkr(collectionsSummary.collectedTotal)}</p>
                </div>
              </div>
              <Link
                href={`/collections/receivables?partyId=${encodeURIComponent(row.id)}&open=0`}
                onClick={() => onOpenChange(false)}
                className="mt-0.5 inline-flex w-fit items-center gap-1 text-xs font-semibold text-[var(--color-lime)] underline-offset-4 hover:underline"
              >
                View in Pending Cash List →
              </Link>
            </div>
          ) : null}

          <ErpAsideFooter>
            <ErpAsideProgress value={(okCount / 4) * 100} label={`${readyLabel} progress`} />
            <ErpAsideStatus tone={okCount === 4 ? "ok" : "part"}>
              {okCount === 4
                ? `${readyLabel} (4 of 4)`
                : `${okCount} of 4 details complete for ${readyLabel.toLowerCase()}.`}
            </ErpAsideStatus>
            <ErpAsideDivider>
              <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                {checks.map((check) => (
                  <div key={check.label} className="flex items-center gap-1.5">
                    <span
                      className={cn(
                        "inline-flex size-4 shrink-0 items-center justify-center rounded-full",
                        check.ok ? "bg-[var(--color-lime)] text-[#1d2b24]" : "bg-[#ffb4a8]/25 text-[#ffb4a8]",
                      )}
                    >
                      {check.ok ? (
                        <Check className="size-2.5" strokeWidth={3} aria-hidden="true" />
                      ) : (
                        <AlertTriangle className="size-2.5" aria-hidden="true" />
                      )}
                    </span>
                    <span className={cn("truncate", check.ok ? "text-white" : "text-white/75")}>{check.label}</span>
                  </div>
                ))}
              </div>
            </ErpAsideDivider>
          </ErpAsideFooter>
        </div>
      }
    >
      <ErpFormField label="Name" htmlFor="edit-party-name" required>
        <Input
          id="edit-party-name"
          className={ERP_FORM_FIELD}
          value={name}
          disabled={disabled}
          onChange={(e) => setName(e.target.value)}
          placeholder="Business / client name"
          autoComplete="off"
          autoFocus={canEdit}
        />
      </ErpFormField>

      <ErpFormField label="Contact reference" htmlFor="edit-party-contact" optional>
        <Input
          id="edit-party-contact"
          className={ERP_FORM_FIELD}
          value={contactName}
          disabled={disabled}
          onChange={(e) => setContactName(e.target.value)}
          placeholder="e.g. Mr. ABC"
          autoComplete="off"
        />
      </ErpFormField>

      {showRentalFields ? (
        <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
          <ErpFormField label="Property number" htmlFor="edit-party-house-no" optional>
            <Input
              id="edit-party-house-no"
              data-ltr
              className={ERP_FORM_FIELD}
              value={houseNo}
              disabled={disabled}
              onChange={(e) => setHouseNo(e.target.value)}
              placeholder="e.g. C63"
              maxLength={100}
              autoComplete="off"
            />
          </ErpFormField>
          <ErpFormField label="Monthly rent" htmlFor="edit-party-monthly-rent" optional>
            <Input
              id="edit-party-monthly-rent"
              data-ltr
              className={cn(ERP_FORM_FIELD, "invoice-amount-ltr tabular-nums")}
              value={monthlyRent}
              disabled={disabled}
              onChange={(e) => setMonthlyRent(sanitizeRentInput(e.target.value))}
              inputMode="decimal"
              placeholder="e.g. 125000"
              autoComplete="off"
            />
          </ErpFormField>
        </div>
      ) : null}

      {showMeterField ? (
        <ErpFormField label="Meter No. / Type" htmlFor="edit-party-meter-no" optional>
          <Input
            id="edit-party-meter-no"
            data-ltr
            className={ERP_FORM_FIELD}
            value={meterNo}
            disabled={disabled}
            onChange={(e) => setMeterNo(e.target.value)}
            placeholder="e.g. 201803163405 ,3/P"
            maxLength={100}
            autoComplete="off"
          />
        </ErpFormField>
      ) : null}

      <div role="group" aria-labelledby="edit-party-reg-label">
        <span id="edit-party-reg-label" className={ERP_FORM_LABEL}>
          FBR registration
        </span>
        <div className="grid grid-cols-2 gap-2.5">
          {(["Registered", "Unregistered"] as const).map((option) => {
            const active = registrationType === option;
            return (
              <button
                key={option}
                type="button"
                aria-pressed={active}
                disabled={disabled}
                onClick={() => setRegistrationType(option)}
                className={cn(
                  "flex h-[52px] items-center gap-3 rounded-[14px] border px-4 text-sm font-semibold transition-colors disabled:opacity-60",
                  ERP_FORM_FOCUS_RING,
                  active ? cn("text-[var(--color-forest)] dark:text-foreground", ERP_FORM_CHOICE_ON) : ERP_FORM_CHOICE_OFF,
                )}
              >
                {option === "Registered" ? (
                  <BadgeCheck className="size-5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
                ) : (
                  <CircleSlash className="size-5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
                )}
                <span className="whitespace-nowrap">{option}</span>
              </button>
            );
          })}
        </div>
      </div>

      <ErpFormField label="NTN" htmlFor="edit-party-ntn" optional={registrationType === "Unregistered"}>
        <NtnInput
          id="edit-party-ntn"
          data-ltr
          className={cn(ERP_FORM_FIELD, "invoice-amount-ltr tabular-nums")}
          value={ntn}
          disabled={disabled}
          onValueChange={setNtn}
          placeholder="1234567-8"
          autoComplete="off"
        />
        <p className={cn("mt-1.5 text-xs font-medium", ntnOk ? "text-[#115c3a] dark:text-[#cdebd6]" : "text-destructive")}>
          {ntnHint}
        </p>
      </ErpFormField>

      <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
        <ErpFormField label="Province" htmlFor="edit-party-province">
          <ErpDropdown
            id="edit-party-province"
            className="h-12 min-h-12 rounded-[14px] bg-[var(--color-field)] text-[15px] font-medium"
            value={province}
            disabled={disabled}
            aria-label="Province"
            placeholder="Select province"
            minMenuWidth={280}
            matchTriggerWidth
            options={PK_PROVINCE_OPTIONS}
            onChange={setProvince}
          />
        </ErpFormField>
        <ErpFormField label="Phone" htmlFor="edit-party-phone" optional error={phoneError}>
          <Input
            id="edit-party-phone"
            data-ltr
            className={cn(ERP_FORM_FIELD, "invoice-amount-ltr tabular-nums")}
            value={phone}
            disabled={disabled}
            onChange={(e) => setPhone(formatPhoneInputAsYouType(e.target.value))}
            placeholder="03001234567"
            inputMode="tel"
            autoComplete="off"
            aria-invalid={Boolean(phoneError)}
          />
        </ErpFormField>
      </div>

      <PartyEmailsField id="edit-party-email" value={emails} disabled={disabled} onChange={setEmails} />

      <ErpFormField label="Address" htmlFor="edit-party-address">
        <Textarea
          id="edit-party-address"
          value={address}
          disabled={disabled}
          onChange={(e) => setAddress(e.target.value)}
          rows={3}
          placeholder="Street, city"
          className="min-h-[88px] resize-none rounded-[14px] border-border bg-[var(--color-field)] px-3.5 py-3 text-[15px] shadow-none focus-visible:border-[var(--color-forest)] focus-visible:bg-card focus-visible:ring-4 focus-visible:ring-[color-mix(in_oklab,var(--color-forest)_16%,transparent)]"
        />
      </ErpFormField>

      <div>
        <button
          type="button"
          aria-expanded={moreOpen}
          onClick={() => setMoreOpen((current) => !current)}
          className={cn(
            "inline-flex min-h-11 items-center gap-2 rounded-lg text-sm font-semibold text-[var(--color-forest)] hover:underline dark:text-[var(--color-lime)]",
            ERP_FORM_FOCUS_RING,
          )}
        >
          <ChevronDown className={cn("size-4 transition-transform", moreOpen && "rotate-180")} aria-hidden="true" />
          {moreOpen ? "Hide extra details" : "More details · Urdu name, CNIC, STRN"}
        </button>

        {moreOpen ? (
          <div className="mt-4 flex flex-col gap-4">
            <ErpFormField label="Urdu name" htmlFor="edit-party-name-ur" optional>
              <Input
                id="edit-party-name-ur"
                dir="auto"
                className={ERP_FORM_FIELD}
                value={nameUr}
                disabled={disabled}
                onChange={(e) => setNameUr(e.target.value)}
                autoComplete="off"
              />
            </ErpFormField>
            <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
              <ErpFormField label="CNIC (13 digits)" htmlFor="edit-party-cnic" optional>
                <Input
                  id="edit-party-cnic"
                  data-ltr
                  className={cn(ERP_FORM_FIELD, "invoice-amount-ltr tabular-nums")}
                  value={cnic}
                  disabled={disabled}
                  onChange={(e) => setCnic(formatCnicInputAsYouType(e.target.value))}
                  inputMode="numeric"
                  maxLength={15}
                  autoComplete="off"
                />
              </ErpFormField>
              <ErpFormField label="STRN (if registered)" htmlFor="edit-party-strn" optional>
                <Input
                  id="edit-party-strn"
                  data-ltr
                  className={cn(ERP_FORM_FIELD, "invoice-amount-ltr tabular-nums")}
                  value={strn}
                  disabled={disabled}
                  onChange={(e) => setStrn(formatStrnInputAsYouType(e.target.value))}
                  inputMode="numeric"
                  maxLength={17}
                  autoComplete="off"
                />
              </ErpFormField>
            </div>
          </div>
        ) : null}
      </div>
    </ErpFormDialog>
  );
}
