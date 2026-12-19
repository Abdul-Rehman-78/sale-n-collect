"use client";

import { useRef } from "react";
import { FileText, House, Zap } from "lucide-react";
import { useI18n } from "@/components/language-provider";
import type { InvoiceTemplateOption } from "@/lib/invoice-templates/options";
import { RENTAL_BILL_TEMPLATE_ID } from "@/lib/invoice-templates/utility-bill/config";
import "./invoice-editor-redesign.css";

/** Cards for choosing the sale invoice type. Arrow keys move the selection (radio-group pattern). */
export function InvoiceTemplatePicker({
  options,
  value,
  onChange,
  disabled = false,
}: {
  options: InvoiceTemplateOption[];
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
}) {
  const { t } = useI18n();
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  function select(index: number) {
    const next = options[index];
    if (!next) return;
    onChange(next.id);
    buttons.current[index]?.focus();
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, index: number) {
    if (disabled) return;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      event.preventDefault();
      select((index + 1) % options.length);
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      event.preventDefault();
      select((index - 1 + options.length) % options.length);
    }
  }

  return (
    <div
      role="radiogroup"
      aria-label={t("invoice.templateLabel")}
      className={["invoice-template-picker", options.length === 2 ? "invoice-template-picker--pair" : ""].join(" ").trim()}
      data-invoice-field="invoiceTemplateId"
    >
      {options.map((option, index) => {
        const selected = option.id === value;
        const Icon = option.id === RENTAL_BILL_TEMPLATE_ID ? House : option.manifest ? Zap : FileText;
        return (
          <button
            key={option.id}
            ref={(node) => {
              buttons.current[index] = node;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            disabled={disabled}
            onClick={() => {
              if (option.id !== value) onChange(option.id);
            }}
            onKeyDown={(event) => onKeyDown(event, index)}
            data-template-id={option.id}
            title={option.label}
            aria-label={option.label}
            className={[
              "invoice-template-card",
              selected ? "invoice-template-card--selected" : "",
              disabled ? "invoice-template-card--disabled" : "",
            ].join(" ")}
          >
            <span className="invoice-template-card__icon-wrap"><Icon className="invoice-template-card__icon" aria-hidden="true" /></span>
            <span className="invoice-template-card__text">
              <span className="invoice-template-card__title">
                <span className="min-w-0 truncate">{option.label}</span>
                {option.isDefault ? <span className="invoice-template-card__badge">{t("invoice.templateDefault")}</span> : null}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
