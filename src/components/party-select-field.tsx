"use client";

import { useEffect, useId, useMemo, useRef, useState, useTransition } from "react";
import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { BadgeCheck, ChevronDown, CircleSlash, Plus } from "lucide-react";

import { Spinner } from "@/components/ui/spinner";
import { toast } from "sonner";
import { checkPartyFbrRegistration, createParty, type PartyRecord } from "@/actions/parties";
import { translateDisplayName } from "@/actions/name-translation";
import { Button } from "@/components/ui/button";
import { ERP_FORM_CHOICE_ON, ERP_FORM_FIELD, ERP_FORM_FOCUS_RING, ERP_FORM_HINT, ERP_FORM_LABEL, ErpFormDialog, ErpFormField, ErpFormSummaryRow } from "@/components/ui/erp-form-dialog";
import { PartyAvatar } from "@/components/collections/party-avatar";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { partySchema } from "@/lib/validations/party";
import { buildPartyProvinceDropdownOptions } from "@/lib/pk-provinces-i18n";
import { dedupeParties } from "@/lib/party-utils";
import { partyDropdownOption } from "@/lib/party-option";
import { useI18n } from "@/components/language-provider";
import { cn } from "@/lib/utils";
import { formatPhoneInputAsYouType } from "@/lib/phone";
import { partyPhoneLengthIssue } from "@/lib/phone-pk";
import { NtnInput } from "@/components/ntn-input";
import { formatCnicInputAsYouType, formatStrnInputAsYouType } from "@/lib/format";

type PartyOption = Pick<PartyRecord, "id" | "name" | "kind"> & { nameUr?: string };

const NEW_PARTY_VALUE = "__new_party__";
const DEFAULT_PARTY_PROVINCE = "Punjab";

export function PartySelectField({
  kind,
  label,
  value,
  parties,
  provinces = [],
  requireFbr = false,
  showRegistrationType = false,
  dropdownClassName,
  labelClassName,
  disabled = false,
  loading = false,
  documentContext,
  onChange,
  onPartyCreated,
  remoteSearch = false,
  onPartyFound,
}: {
  kind: "customer" | "vendor";
  label: string;
  value: string;
  parties: PartyOption[];
  provinces?: { code: string; name: string }[];
  requireFbr?: boolean;
  /** Registration type dropdown in the add-party dialog. Only shown for sandbox testing. */
  showRegistrationType?: boolean;
  dropdownClassName?: string;
  /** Overrides the default field label styling, for screens with their own form label. */
  labelClassName?: string;
  /** Sandbox scenario buyer — selection is fixed for PRAL alignment. */
  disabled?: boolean;
  /** Parties are still loading. The menu shows a loading row instead of an empty list. */
  loading?: boolean;
  /** Pass document type/id so inline create works with sales/purchase document permissions. */
  documentContext?: { type: string; id?: string };
  onChange: (partyId: string) => void;
  onPartyCreated: (party: PartyRecord) => void;
  /**
   * Search the server as the user types instead of filtering the full list in memory.
   * The picker opens at once, even while the document's catalog is still loading.
   */
  remoteSearch?: boolean;
  /** A party picked from remote results. Lets the editor keep its details (for example the client summary). */
  onPartyFound?: (party: PartyRecord) => void;
}) {
  const { t, locale } = useI18n();
  const autoDropdownId = useId();
  const registrationVisible = showRegistrationType;
  const quotationPartyOnly = documentContext?.type === "sale_quotation";
  const dialogRtl = locale === "ur-ar";
  const textInputDir = locale === "ur-ar" ? "auto" : undefined;
  const [open, setOpen] = useState(false);
  const [quotationQuery, setQuotationQuery] = useState("");
  const [quotationOpen, setQuotationOpen] = useState(false);
  const quotationAnchorRef = useRef<HTMLDivElement>(null);
  const [remoteQuery, setRemoteQuery] = useState("");
  const [remoteItems, setRemoteItems] = useState<PartyRecord[] | null>(null);
  const [remoteBusy, setRemoteBusy] = useState(false);
  const [chosen, setChosen] = useState<PartyRecord | null>(null);

  // Debounced server search. Typing shows the last results until the new ones arrive, so the list does not flicker.
  useEffect(() => {
    // The quotation picker filters the already-loaded list in memory, so it never reads server results.
    if (!remoteSearch || quotationPartyOnly) return;
    let cancelled = false;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setRemoteBusy(true);
      fetch(`/api/editor/parties?kind=${kind}&q=${encodeURIComponent(remoteQuery)}`, { signal: controller.signal, cache: "no-store" })
        .then((response) => (response.ok ? response.json() : Promise.reject(new Error("Party search failed."))))
        .then((data: { parties: PartyRecord[] }) => {
          if (!cancelled) setRemoteItems(data.parties);
        })
        .catch(() => {
          if (!cancelled) setRemoteItems((previous) => previous ?? []);
        })
        .finally(() => {
          if (!cancelled) setRemoteBusy(false);
        });
    }, remoteQuery.trim() ? 180 : 0);
    return () => {
      cancelled = true;
      controller.abort();
      clearTimeout(timer);
    };
  }, [remoteSearch, quotationPartyOnly, kind, remoteQuery]);
  const quotationListRef = useRef<HTMLUListElement>(null);
  const [pending, start] = useTransition();
  const [translatePending, startTranslate] = useTransition();
  const [name, setName] = useState("");
  const [nameUr, setNameUr] = useState("");
  const [contactName, setContactName] = useState("");
  const [ntn, setNtn] = useState("");
  const [strn, setStrn] = useState("");
  const [cnic, setCnic] = useState("");
  const [registrationType, setRegistrationType] = useState<"Registered" | "Unregistered">("Registered");
  const [registrationOverride, setRegistrationOverride] = useState<"Registered" | "Unregistered" | null>(null);
  const [province, setProvince] = useState(DEFAULT_PARTY_PROVINCE);
  const [phone, setPhone] = useState("");
  const phoneError = partyPhoneLengthIssue(phone);
  const [address, setAddress] = useState("");

  function resetForm() {
    setName("");
    setNameUr("");
    setContactName("");
    setNtn("");
    setStrn("");
    setCnic("");
    setRegistrationType(quotationPartyOnly ? "Unregistered" : "Registered");
    setRegistrationOverride(null);
    setProvince(DEFAULT_PARTY_PROVINCE);
    setPhone("");
    setAddress("");
  }

  function handleOpen(initialName = "") {
    resetForm();
    setName(initialName);
    setOpen(true);
  }

  function handleTranslateUrdu() {
    const source = name.trim();
    if (!source) return;
    startTranslate(async () => {
      const result = await translateDisplayName({
        sourceText: source,
        entityKind: "party",
        partyKind: kind,
        document: documentContext,
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setNameUr(result.text);
    });
  }

  // Live PRAL lookup once a full NTN (7) or CNIC (13) is typed.
  const lookupId = (() => {
    const ntnDigits = ntn.replace(/\D/g, "");
    const cnicDigits = cnic.replace(/\D/g, "");
    if (ntnDigits.length === 7) return ntnDigits;
    if (!ntnDigits && cnicDigits.length === 13) return cnicDigits;
    return "";
  })();
  const [fbrLookup, setFbrLookup] = useState<{ id: string; type: "Registered" | "Unregistered" | null } | null>(null);
  const [fbrChecking, setFbrChecking] = useState(false);
  useEffect(() => {
    if (!open || !lookupId) {
      setFbrLookup(null);
      setFbrChecking(false);
      return;
    }
    let cancelled = false;
    setFbrChecking(true);
    const timer = setTimeout(() => {
      checkPartyFbrRegistration(lookupId)
        .then((result) => {
          if (!cancelled) setFbrLookup({ id: lookupId, type: result.type });
        })
        .catch(() => {
          if (!cancelled) setFbrLookup({ id: lookupId, type: null });
        })
        .finally(() => {
          if (!cancelled) setFbrChecking(false);
        });
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, lookupId]);
  const fbrChecked = fbrLookup && fbrLookup.id === lookupId ? fbrLookup.type : null;

  const effectiveRegistrationType: "Registered" | "Unregistered" = registrationOverride
    ? registrationOverride
    : registrationVisible
    ? registrationType
    : fbrChecked
      ? fbrChecked
      : ntn.trim() || strn.trim() || (requireFbr && !cnic.trim())
      ? "Registered"
      : "Unregistered";

  function handleSave() {
    const parsed = partySchema.safeParse({
      kind,
      name,
      nameUr,
      contactName,
      ntn,
      strn,
      cnic,
      registrationType: effectiveRegistrationType,
      province,
      phone,
      address,
      requireFbr,
    });

    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message || "Please check the form fields.");
      return;
    }

    start(async () => {
      const result = await createParty({ ...parsed.data, document: documentContext });
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      onPartyCreated(result.party);
      onChange(result.party.id);
      if (quotationPartyOnly) setQuotationQuery(result.party.name);
      setOpen(false);
      toast.success(`${label} added`);
    });
  }

  const options = useMemo(() => dedupeParties(parties.filter((p) => p.kind === kind), value), [parties, kind, value]);
  const localizedOptions = useMemo(() => options.map((party) => ({ party, option: partyDropdownOption(party, locale) })), [options, locale]);
  const quotationMatches = useMemo(() => {
    const query = quotationQuery.trim().toLowerCase();
    if (!query) return localizedOptions.slice(0, 50);
    return localizedOptions.filter(({ party, option }) => `${party.name} ${option.label}`.toLowerCase().includes(query)).slice(0, 50);
  }, [localizedOptions, quotationQuery]);
  useEffect(() => {
    if (!quotationPartyOnly) return;
    const selected = localizedOptions.find(({ party }) => party.id === value);
    if (selected) setQuotationQuery(selected.option.label);
  }, [quotationPartyOnly, localizedOptions, value]);

  function selectQuotationParty(party: PartyOption, labelText: string) {
    setQuotationQuery(labelText);
    setQuotationOpen(false);
    onChange(party.id);
  }

  // With remote search the menu shows server results, plus the selected party so its label always resolves.
  const remoteOptions = useMemo(() => {
    if (!remoteSearch) return options;
    const shown: PartyOption[] = remoteItems ?? [];
    const selected = options.find((party) => party.id === value) ?? chosen;
    return dedupeParties(selected && !remoteQuery.trim() ? [selected, ...shown] : shown, value);
  }, [remoteSearch, options, remoteItems, value, chosen, remoteQuery]);

  function handleSelectChange(next: string) {
    if (disabled) return;
    if (next === NEW_PARTY_VALUE) {
      handleOpen();
      return;
    }
    const picked = remoteItems?.find((party) => party.id === next);
    if (picked) {
      setChosen(picked);
      onPartyFound?.(picked);
    }
    onChange(next);
  }

  const newLabel = "+ New vendor";
  const provinceOptions = buildPartyProvinceDropdownOptions(provinces, locale, t).sort((a, b) => {
    if (a.value === DEFAULT_PARTY_PROVINCE) return -1;
    if (b.value === DEFAULT_PARTY_PROVINCE) return 1;
    return 0;
  });
  const provincePlaceholder = t("pkProvince.select");

  return (
    <Field className="min-w-0">
      <FieldLabel htmlFor="party" className={labelClassName}>{label}</FieldLabel>
      {quotationPartyOnly ? <div ref={quotationAnchorRef} className="relative min-w-0">
        <div className="relative">
          <Input
            value={quotationQuery}
            onChange={(event) => { setQuotationQuery(event.target.value); setQuotationOpen(true); if (value) onChange(""); }}
            onFocus={() => setQuotationOpen(true)}
            onKeyDown={(event) => {
              if (event.key === "Escape") setQuotationOpen(false);
              if (event.key === "ArrowDown" && quotationOpen) { event.preventDefault(); quotationListRef.current?.querySelector<HTMLButtonElement>("button")?.focus(); }
              if (event.key === "Enter") {
                event.preventDefault();
                const query = quotationQuery.trim().toLowerCase();
                const exactMatch = quotationMatches.find(({ party }) => party.name.toLowerCase() === query);
                if (exactMatch) selectQuotationParty(exactMatch.party, exactMatch.option.label);
                else if (query && !quotationMatches.length) { setQuotationOpen(false); handleOpen(quotationQuery.trim()); }
                else quotationListRef.current?.querySelector<HTMLButtonElement>('li[role="option"] button')?.focus();
              }
            }}
            aria-label={label}
            aria-expanded={quotationOpen}
            aria-autocomplete="list"
            role="combobox"
            autoComplete="off"
            placeholder="Select or type a party name"
            disabled={disabled || loading}
            className={cn("invoice-control w-full pe-10", dropdownClassName)}
          />
          <button type="button" aria-label="Show client list" onClick={() => { if (!disabled && !loading) setQuotationOpen((open) => !open); }} className="absolute inset-y-0 end-0 flex w-10 items-center justify-center text-muted-foreground hover:text-foreground" disabled={disabled || loading}>
            <ChevronDown className="size-4" />
          </button>
        </div>
        <PopoverPrimitive.Root open={quotationOpen} onOpenChange={setQuotationOpen}>
          <PopoverPrimitive.Portal>
            <PopoverPrimitive.Positioner anchor={quotationAnchorRef} side="bottom" align="start" sideOffset={4} collisionPadding={12} className="isolate z-[200]">
              <PopoverPrimitive.Popup initialFocus={false} finalFocus={false} className="w-[var(--anchor-width)] max-w-[calc(100vw-24px)] rounded-xl border border-border bg-popover text-popover-foreground shadow-md">
                {loading ? <p className="px-3 py-2.5 text-sm text-muted-foreground">{t("loading.menu")}</p> : <ul ref={quotationListRef} role="listbox" aria-label={label} className="scrollbar-hide max-h-[min(280px,var(--available-height))] overflow-auto p-1" onMouseDown={(event) => event.preventDefault()} onKeyDown={(event) => {
                  if (!(["ArrowDown", "ArrowUp"].includes(event.key))) return;
                  event.preventDefault();
                  const buttons = Array.from(quotationListRef.current?.querySelectorAll<HTMLButtonElement>("button") ?? []);
                  const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
                  const direction = event.key === "ArrowDown" ? 1 : -1;
                  buttons[(current + direction + buttons.length) % buttons.length]?.focus();
                }}>
                  {quotationMatches.map(({ party, option }) => <li key={party.id} role="option" aria-selected={party.id === value}><button type="button" className="w-full rounded-md px-3 py-2.5 text-start text-sm hover:bg-muted hover:font-bold focus:bg-muted focus:outline-none" onClick={() => selectQuotationParty(party, option.label)}>{option.label}</button></li>)}
                  {quotationQuery.trim() && !quotationMatches.length ? <li><button type="button" className="flex w-full items-center gap-2 rounded-md border-t border-border px-3 py-2.5 text-start text-sm font-medium text-[var(--color-forest)] hover:bg-muted" onClick={() => { setQuotationOpen(false); handleOpen(quotationQuery.trim()); }}><Plus className="size-4" />Add “{quotationQuery.trim()}”</button></li> : null}
                  {!quotationMatches.length && !quotationQuery.trim() ? <li className="px-3 py-2.5 text-sm text-muted-foreground">No clients yet</li> : null}
                </ul>}
              </PopoverPrimitive.Popup>
            </PopoverPrimitive.Positioner>
          </PopoverPrimitive.Portal>
        </PopoverPrimitive.Root>
      </div> : <ErpDropdown
        id={`party-${autoDropdownId}`}
        value={value}
        aria-label={label}
        disabled={disabled}
        loading={remoteSearch ? false : loading}
        className={cn("min-w-0 max-w-full", dropdownClassName)}
        placeholder="Select"
        options={[
          ...(remoteSearch ? remoteOptions : options).map((p) => partyDropdownOption(p, locale)),
          ...(disabled || kind === "customer" ? [] : [{ value: NEW_PARTY_VALUE, label: newLabel }]),
        ]}
        searchable={kind === "customer" || remoteSearch}
        onSearchChange={remoteSearch ? setRemoteQuery : undefined}
        searching={remoteSearch && remoteBusy}
        searchPlaceholder={kind === "customer" ? t("party.searchCustomers") : undefined}
        noResultsLabel={kind === "customer" ? t("party.noCustomersFound") : undefined}
        addAction={kind === "customer" && !disabled ? { label: t("party.addCustomer"), onClick: handleOpen } : undefined}
        onChange={handleSelectChange}
      />}

      <ErpFormDialog
        open={open}
        onOpenChange={setOpen}
        dir={dialogRtl ? "rtl" : undefined}
        title={kind === "customer" ? t("instructions.party.newCustomer") : t("instructions.party.newVendor")}
        submitLabel={kind === "customer" ? "Save customer" : "Save vendor"}
        busy={pending}
        submitDisabled={!name.trim()}
        onSubmit={handleSave}
        aside={
          <div className="flex flex-col gap-5 md:gap-6">
            <div className="flex items-center gap-3">
              <PartyAvatar name={name.trim() || (kind === "customer" ? "New customer" : "New vendor")} phone={phone} className="size-14" />
              <div className="min-w-0">
                <p className="break-words text-base font-semibold leading-tight">
                  {name.trim() || (kind === "customer" ? "New customer" : "New vendor")}
                </p>
                <p className="mt-0.5 text-[13px] text-white/80">{kind === "customer" ? "Customer" : "Vendor"}</p>
                {nameUr.trim() ? <p dir="auto" className="mt-0.5 break-words text-[13px] text-white/80">{nameUr.trim()}</p> : null}
              </div>
            </div>
            {!quotationPartyOnly ? (
              <>
                <div className="rounded-2xl bg-white/10 px-4 py-1.5 divide-y divide-white/15">
                  <ErpFormSummaryRow label="NTN" value={ntn.trim() || "—"} />
                  <ErpFormSummaryRow label="CNIC" value={cnic.trim() || "—"} />
                  <ErpFormSummaryRow label="Province" value={province || "—"} />
                </div>
                <div className="flex items-start gap-2.5 md:mt-auto">
                  <span
                    aria-hidden="true"
                    className={cn("mt-1.5 size-2 shrink-0 rounded-full", fbrChecking ? "bg-white/60" : effectiveRegistrationType === "Registered" ? "bg-[var(--color-lime-strong)]" : "bg-[#ffd479]")}
                  />
                  <p role="status" className="text-[13.5px] leading-snug">
                    {fbrChecking
                      ? "Checking FBR registration…"
                      : fbrChecked
                        ? `FBR says ${fbrChecked.toLowerCase()}.`
                        : effectiveRegistrationType === "Registered"
                          ? "Registered with FBR."
                          : "Not registered with FBR."}
                  </p>
                </div>
              </>
            ) : null}
          </div>
        }
      >
        <ErpFormField label="Name" htmlFor="party-name">
          <Input
            id="party-name"
            dir={textInputDir}
            className={ERP_FORM_FIELD}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Business / client name"
            autoComplete="off"
            autoFocus
          />
        </ErpFormField>
        <ErpFormField label={t("master.contactName")} htmlFor="party-contact-name" optional>
          <Input
            id="party-contact-name"
            dir={textInputDir}
            className={ERP_FORM_FIELD}
            value={contactName}
            onChange={(e) => setContactName(e.target.value)}
            placeholder={t("master.contactNamePlaceholder")}
            autoComplete="off"
          />
        </ErpFormField>
        {!quotationPartyOnly ? <>
          <ErpFormField label={t("master.nameUr")} htmlFor="party-name-ur" optional>
            <div className="flex gap-2">
              <Input
                id="party-name-ur"
                dir="auto"
                className={cn(ERP_FORM_FIELD, "min-w-0 flex-1")}
                value={nameUr}
                onChange={(e) => setNameUr(e.target.value)}
                autoComplete="off"
              />
              <Button
                type="button"
                variant="outline"
                className="h-12 shrink-0 gap-1.5 rounded-[14px] px-4 text-[14px] font-semibold"
                disabled={!name.trim() || translatePending}
                onClick={handleTranslateUrdu}
              >
                {translatePending ? <Spinner className="size-4" aria-hidden /> : null}
                {t("master.translateUrdu")}
              </Button>
            </div>
          </ErpFormField>
          <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
            <ErpFormField label={<>NTN{effectiveRegistrationType === "Unregistered" ? <span className={ERP_FORM_HINT}>Optional</span> : null}</>} htmlFor="party-ntn">
              <NtnInput
                id="party-ntn"
                data-ltr
                className={cn(ERP_FORM_FIELD, "invoice-amount-ltr")}
                value={ntn}
                onValueChange={setNtn}
                placeholder="1234567-8"
                autoComplete="off"
              />
              {ntn.trim() ? (
                <a
                  href="https://iris.fbr.gov.pk/#verifications"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(ntn.replace(/\D/g, ""));
                      toast.success("NTN copied — paste it on the FBR page");
                    } catch {
                      toast.error("Couldn't copy the NTN");
                    }
                  }}
                  className="mt-1.5 inline-block text-xs font-semibold text-[var(--color-forest)] underline underline-offset-2 dark:text-[var(--color-lime)]"
                >
                  Check FBR registration
                </a>
              ) : null}
            </ErpFormField>
            <ErpFormField label="CNIC (13 digits)" htmlFor="party-cnic">
              <Input
                id="party-cnic"
                data-ltr
                className={cn(ERP_FORM_FIELD, "invoice-amount-ltr tabular-nums")}
                value={cnic}
                onChange={(e) => setCnic(formatCnicInputAsYouType(e.target.value))}
                placeholder="4210112345671"
                inputMode="numeric"
                maxLength={15}
                autoComplete="off"
              />
              {cnic.trim() && !ntn.trim() ? (
                <a
                  href="https://iris.fbr.gov.pk/#verifications"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(cnic.replace(/\D/g, ""));
                      toast.success("CNIC copied — paste it on the FBR page");
                    } catch {
                      toast.error("Couldn't copy the CNIC");
                    }
                  }}
                  className="mt-1.5 inline-block text-xs font-semibold text-[var(--color-forest)] underline underline-offset-2 dark:text-[var(--color-lime)]"
                >
                  Check FBR registration
                </a>
              ) : null}
            </ErpFormField>
          </div>
          <ErpFormField label="STRN (if registered)" htmlFor="party-strn" optional>
            <Input
              id="party-strn"
              data-ltr
              className={cn(ERP_FORM_FIELD, "invoice-amount-ltr tabular-nums")}
              value={strn}
              onChange={(e) => setStrn(formatStrnInputAsYouType(e.target.value))}
              placeholder="3277876123456"
              inputMode="numeric"
              maxLength={13}
              autoComplete="off"
            />
          </ErpFormField>
          <div role="group" aria-labelledby="party-registration">
            <span id="party-registration" className={ERP_FORM_LABEL}>FBR registration</span>
            <div className="grid grid-cols-2 gap-2.5">
              {(["Registered", "Unregistered"] as const).map((option) => {
                const active = effectiveRegistrationType === option;
                return (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={active}
                    onClick={() => { setRegistrationType(option); setRegistrationOverride(option); }}
                    className={cn(
                      "flex h-[52px] items-center gap-3 rounded-[14px] border px-4 text-sm font-semibold transition-colors",
                      ERP_FORM_FOCUS_RING,
                      active ? cn("text-[var(--color-forest)] dark:text-foreground", ERP_FORM_CHOICE_ON) : "border-border bg-card hover:bg-[var(--color-field)]",
                    )}
                  >
                    {option === "Registered" ? <BadgeCheck className="size-5 shrink-0" strokeWidth={1.8} aria-hidden="true" /> : <CircleSlash className="size-5 shrink-0" strokeWidth={1.8} aria-hidden="true" />}
                    <span className="whitespace-nowrap">{option}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
            <ErpFormField label={t("master.province")} htmlFor="party-province" optional={!requireFbr}>
              <ErpDropdown
                id="party-province"
                className="h-12 min-h-12 rounded-[14px] bg-[var(--color-field)] text-[15px] font-medium"
                value={province}
                aria-label={t("master.province")}
                placeholder={provincePlaceholder}
                minMenuWidth={280}
                matchTriggerWidth
                options={provinceOptions}
                onChange={setProvince}
              />
            </ErpFormField>
            <ErpFormField label="Phone" htmlFor="party-phone" optional error={phoneError}>
              <Input
                id="party-phone"
                data-ltr
                className={cn(ERP_FORM_FIELD, "invoice-amount-ltr tabular-nums")}
                value={phone}
                onChange={(e) => setPhone(formatPhoneInputAsYouType(e.target.value))}
                placeholder="021-34567890"
                inputMode="tel"
                autoComplete="off"
                aria-invalid={Boolean(phoneError)}
              />
            </ErpFormField>
          </div>
          <ErpFormField label="Address" htmlFor="party-address" optional={!requireFbr}>
            <Textarea
              id="party-address"
              dir={textInputDir}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Street, city"
              rows={3}
              className="min-h-[88px] resize-none rounded-[14px] border-border bg-[var(--color-field)] px-3.5 py-3 text-[15px] shadow-none"
            />
          </ErpFormField>
        </> : null}
      </ErpFormDialog>
    </Field>
  );
}
