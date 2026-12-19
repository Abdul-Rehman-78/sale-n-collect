"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Check, Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { partyTaxDisplay } from "@/lib/format";
import { formatDisplayPhone } from "@/lib/phone";
import type { PartyRecord } from "@/lib/party-record";
import { cn } from "@/lib/utils";

type Props = {
  id?: string;
  value: string;
  selectedPartyId?: string | null;
  onValueChange: (value: string) => void;
  onSelectParty: (party: PartyRecord) => void;
  placeholder?: string;
  className?: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
  "aria-required"?: boolean;
};

function partySubtitle(party: PartyRecord): string {
  const tax = party.ntn
    ? `NTN ${partyTaxDisplay("ntn", party.ntn)}`
    : party.cnic
      ? `CNIC ${partyTaxDisplay("cnic", party.cnic)}`
      : "";
  const phone = party.phone ? formatDisplayPhone(party.phone) : "";
  return [tax, phone, party.email].filter(Boolean).join(" · ");
}

/**
 * Searchable combobox backed by Maintain -> Clients (`/api/editor/parties?kind=customer`).
 * Users can pick an existing client (filling tax/contact details and linking `partyId`) or keep typing
 * a new client name, which is created in Maintain -> Clients on save.
 */
export function CollectionClientCombobox({
  id,
  value,
  selectedPartyId,
  onValueChange,
  onSelectParty,
  placeholder,
  className,
  ...aria
}: Props) {
  const listId = useId();
  const [focused, setFocused] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<PartyRecord[]>([]);
  const [active, setActive] = useState(-1);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!focused || dismissed) {
      abortRef.current?.abort();
      return;
    }
    const query = value.trim();
    const delay = query ? 180 : 0;
    const timer = window.setTimeout(() => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setLoading(true);
      fetch(`/api/editor/parties?kind=customer&q=${encodeURIComponent(query)}`, {
        signal: controller.signal,
        cache: "no-store",
      })
        .then(async (res) => {
          if (!res.ok) return [] as PartyRecord[];
          const payload = (await res.json()) as { parties?: PartyRecord[] };
          return Array.isArray(payload.parties) ? payload.parties : [];
        })
        .then((parties) => {
          if (controller.signal.aborted) return;
          setItems(parties);
          setActive(-1);
        })
        .catch(() => {
          if (!controller.signal.aborted) setItems([]);
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, delay);

    return () => {
      window.clearTimeout(timer);
      abortRef.current?.abort();
    };
  }, [dismissed, focused, value]);

  const trimmed = value.trim();
  const hasExactNameMatch =
    Boolean(selectedPartyId) ||
    items.some((party) => party.name.trim().toLowerCase() === trimmed.toLowerCase());
  const showHint = Boolean(trimmed) && !loading && !hasExactNameMatch;
  const open = focused && !dismissed && (loading || items.length > 0 || showHint);

  function pick(party: PartyRecord) {
    onSelectParty(party);
    setDismissed(true);
    setActive(-1);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (!items.length) return;
      event.preventDefault();
      if (!open) {
        setDismissed(false);
        setActive(event.key === "ArrowDown" ? 0 : items.length - 1);
        return;
      }
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((current) =>
        current === -1 && step === -1 ? items.length - 1 : (current + step + items.length) % items.length,
      );
    } else if (event.key === "Enter" && open && active >= 0 && items[active]) {
      event.preventDefault();
      pick(items[active]!);
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      event.stopPropagation();
      setDismissed(true);
      setActive(-1);
    }
  }

  return (
    <div className="relative">
      <Input
        {...aria}
        id={id}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
        autoComplete="off"
        placeholder={placeholder}
        className={className}
        value={value}
        onChange={(event) => {
          onValueChange(event.target.value);
          setDismissed(false);
          setActive(-1);
        }}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          setActive(-1);
          setLoading(false);
        }}
        onKeyDown={onKeyDown}
      />
      {open ? (
        <ul
          id={listId}
          role="listbox"
          aria-label="Matching Maintain clients"
          className="scrollbar-hide absolute inset-x-0 top-full z-50 mt-1 max-h-60 overflow-y-auto rounded-xl border border-border bg-popover p-1 text-sm text-popover-foreground shadow-lg"
        >
          {loading && items.length === 0 ? (
            <li className="flex items-center gap-2 px-3 py-2 text-xs text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
              Searching clients…
            </li>
          ) : null}
          {items.map((party, index) => {
            const sub = partySubtitle(party);
            const selected = party.id === selectedPartyId;
            return (
              <li
                key={party.id}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={index === active || selected}
                onMouseDown={(event) => {
                  event.preventDefault();
                  pick(party);
                }}
                onMouseEnter={() => setActive(index)}
                className={cn(
                  "flex cursor-pointer items-center justify-between gap-2 rounded-lg px-3 py-2 text-left transition-colors hover:font-bold",
                  index === active && "bg-[var(--color-violet-soft)] font-bold",
                )}
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate leading-5">{party.name}</div>
                  {sub ? <div className="truncate text-xs font-normal text-muted-foreground">{sub}</div> : null}
                </div>
                {selected ? <Check className="size-4 shrink-0 text-[var(--color-forest)]" aria-hidden /> : null}
              </li>
            );
          })}
          {showHint ? (
            <li className="border-t border-border/60 px-3 py-2 text-xs text-muted-foreground">
              Will add &ldquo;{trimmed}&rdquo; to Maintain → Clients on save
            </li>
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}
