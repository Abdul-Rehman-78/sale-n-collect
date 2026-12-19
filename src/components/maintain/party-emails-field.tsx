"use client";

import { useState } from "react";
import { Mail, Plus, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { isValidEmail } from "@/lib/document-email/recipients";
import { MAX_PARTY_EMAILS } from "@/lib/party-emails";
import { cn } from "@/lib/utils";

/**
 * Email addresses for a client or vendor, one per row. The first is the primary address; invoices
 * are emailed to every address (any can be unticked when sending). Add more below the list.
 */
export function PartyEmailsField({
  id,
  value,
  onChange,
  disabled = false,
}: {
  id?: string;
  value: string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const atLimit = value.length >= MAX_PARTY_EMAILS;

  function add() {
    const next = draft.trim().replace(/[,;]+$/, "");
    if (!next) return;
    if (!isValidEmail(next)) {
      setError("Enter a valid email address");
      return;
    }
    setError("");
    setDraft("");
    if (value.some((e) => e.toLowerCase() === next.toLowerCase())) return;
    onChange([...value, next]);
  }

  return (
    <div className="flex min-w-0 flex-col gap-2" data-ltr>
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-sm font-medium text-foreground">
          Email <span className="text-muted-foreground font-normal">Optional</span>
        </label>
        {value.length > 1 ? (
          <span className="text-muted-foreground text-xs">{value.length} addresses</span>
        ) : null}
      </div>
      {value.length > 0 ? (
        <ul className="flex flex-col gap-1.5">
          {value.map((address, index) => (
            <li
              key={address}
              className="flex min-h-11 min-w-0 items-center gap-2 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-field)] ps-3 pe-1"
            >
              <Mail aria-hidden="true" className="text-muted-foreground size-4 shrink-0" />
              <span className="min-w-0 flex-1 truncate text-sm">{address}</span>
              {index === 0 ? (
                <span className="bg-primary/10 text-primary shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold">
                  Primary
                </span>
              ) : (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onChange([address, ...value.filter((e) => e !== address)])}
                  className="text-muted-foreground hover:text-foreground shrink-0 rounded-md px-1.5 py-1 text-xs font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50"
                >
                  Make primary
                </button>
              )}
              <button
                type="button"
                aria-label={`Remove ${address}`}
                disabled={disabled}
                onClick={() => onChange(value.filter((e) => e !== address))}
                className="text-muted-foreground hover:text-foreground inline-flex size-9 shrink-0 items-center justify-center rounded-lg focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50"
              >
                <X aria-hidden="true" className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {atLimit ? (
        <p className="text-muted-foreground text-xs">Up to {MAX_PARTY_EMAILS} addresses.</p>
      ) : (
        <div className="flex items-center gap-2">
          <Input
            id={id}
            type="email"
            inputMode="email"
            autoComplete="off"
            data-ltr
            className={cn("h-11 min-w-0 flex-1 rounded-xl", error && "border-destructive")}
            value={draft}
            disabled={disabled}
            placeholder={value.length === 0 ? "billing@company.com" : "Add another email"}
            aria-invalid={Boolean(error)}
            onChange={(e) => {
              setDraft(e.target.value);
              if (error) setError("");
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === ",") {
                e.preventDefault();
                add();
              }
            }}
            onBlur={add}
          />
          <Button type="button" variant="outline" disabled={disabled || !draft.trim()} onClick={add} className="h-11 shrink-0 rounded-xl">
            <Plus aria-hidden="true" className="size-4" />
            Add
          </Button>
        </div>
      )}
      {error ? <p className="text-destructive text-xs">{error}</p> : null}
      {value.length > 1 ? (
        <p className="text-muted-foreground text-xs">Invoices go to every address; you can untick any when sending.</p>
      ) : null}
    </div>
  );
}
