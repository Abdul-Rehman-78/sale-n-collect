import { z } from "zod";
import { roundPkr } from "@/lib/collections/merge-invoices";
import { PREVIOUS_BALANCE_SERVICE_MAX } from "@/lib/collections/previous-balance";
import { isValidEmail } from "@/lib/document-email/recipients";
import { isValidPhone } from "@/lib/phone";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const recurringPlanServiceLineSchema = z.object({
  itemId: z.string().trim().min(1, "Select a service."),
  itemName: z.string().trim().max(200).default(""),
  description: z.string().trim().max(500).default(""),
  hsCode: z.string().trim().max(32).default(""),
  uomCode: z.string().trim().min(1).max(24).default("pcs"),
  qty: z.coerce.number().finite().positive("Quantity must be greater than 0."),
  rate: z.coerce.number().finite().positive("Monthly rate must be greater than 0."),
  taxRate: z.coerce.number().finite().min(0, "Tax % cannot be negative.").max(100, "Tax % cannot exceed 100."),
  saleType: z.string().trim().max(120).default("Services"),
});

/**
 * One previous-balance month. `service` must be kept here: zod drops unknown keys, and a dropped
 * service silently turns every month back into the current charge's service on the invoice.
 */
export const previousBalanceItemSchema = z.object({
  month: z.string().trim().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Select a valid month."),
  amount: z.coerce.number().finite().positive("Enter an amount greater than 0."),
  service: z
    .string()
    .trim()
    .max(PREVIOUS_BALANCE_SERVICE_MAX, `Service must be ${PREVIOUS_BALANCE_SERVICE_MAX} characters or fewer.`)
    .optional(),
});

export const saveRecurringPlanSchema = z
  .object({
    id: z.string().trim().optional(),
    partyId: z.string().trim().default(""),
    newParty: z
      .object({
        name: z.string().trim().min(1, "Enter the customer's name.").max(200),
        email: z.string().trim().max(200).default(""),
        phone: z.string().trim().max(80).default(""),
        taxId: z.string().trim().max(20).default(""),
      })
      .nullish(),
    invoiceMode: z.enum(["sale_invoice", "collection_receivable"]),
    description: z.string().trim().max(1000).default(""),
    templateId: z.string().trim().max(80).default(""),
    startDate: z.string().trim().regex(ISO_DATE_RE, "Enter a valid start date."),
    endDate: z
      .union([z.string().trim().regex(ISO_DATE_RE, "Enter a valid end date."), z.literal(""), z.null()])
      .optional()
      .transform((value) => (value && value.length > 0 ? value : null)),
    billingDay: z.coerce.number().int().min(1).max(28).default(1),
    isLastDayOfMonth: z.boolean().default(false),
    status: z.enum(["active", "paused", "cancelled"]).default("active"),
    postingBehavior: z.enum(["draft", "post"]).default("draft"),
    submitToFbr: z.boolean().default(false),
    sendEmailOnPost: z.boolean().default(false),
    sendWhatsAppOnPost: z.boolean().default(false),
    services: z.array(recurringPlanServiceLineSchema).default([]),
    serviceNames: z.array(z.string().trim().min(1).max(200)).default([]),
    monthlyAmount: z.coerce.number().finite().min(0).default(0),
    /** One-time carry-forward added to the next collection invoice, then cleared. */
    previousBalance: z.coerce.number().finite().min(0, "Previous balance cannot be negative.").default(0),
    /** Per-month breakdown of previous balances (validated against next billing month in saveRecurringPlan). */
    previousBalanceItems: z.array(previousBalanceItemSchema).max(36).default([]),
  })
  .superRefine((data, ctx) => {
    if (!data.partyId && !data.newParty) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["partyId"],
        message: "Select a customer.",
      });
    }
    if (data.endDate && data.endDate < data.startDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["endDate"],
        message: "End date must be on or after the start date.",
      });
    }
    if (data.invoiceMode === "sale_invoice") {
      if (data.services.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["services"],
          message: "Add at least one service from the catalog.",
        });
      }
    } else {
      if (data.serviceNames.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["serviceNames"],
          message: "Select or enter at least one service.",
        });
      }
      if (!(data.monthlyAmount > 0)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["monthlyAmount"],
          message: "Monthly amount must be greater than 0.",
        });
      }
    }
  });

export type SaveRecurringPlanInput = z.infer<typeof saveRecurringPlanSchema>;

export function computeSalePlanTotals(
  services: ReadonlyArray<{ qty: number; rate: number; taxRate: number }>,
): { subtotal: number; taxAmount: number; monthlyAmount: number } {
  let subtotal = 0;
  let taxAmount = 0;
  for (const line of services) {
    const base = roundPkr((Number(line.qty) || 0) * (Number(line.rate) || 0));
    const tax = roundPkr((base * (Number(line.taxRate) || 0)) / 100);
    subtotal = roundPkr(subtotal + base);
    taxAmount = roundPkr(taxAmount + tax);
  }
  return {
    subtotal,
    taxAmount,
    monthlyAmount: roundPkr(subtotal + taxAmount),
  };
}

export function detectPlanHealthIssues(args: {
  plan: { partyId: string; invoiceMode: "sale_invoice" | "collection_receivable"; serviceNames?: string[] };
  services: ReadonlyArray<{ itemId: string; itemName: string }>;
  existingPartyIds: ReadonlySet<string>;
  existingServiceItemIds: ReadonlySet<string>;
}): string[] {
  const issues: string[] = [];
  if (!args.plan.partyId || !args.existingPartyIds.has(args.plan.partyId)) {
    issues.push("Customer missing");
  }
  if (args.plan.invoiceMode === "sale_invoice") {
    if (!args.services.length) {
      issues.push("No services");
    } else {
      const missing = args.services
        .filter((s) => !args.existingServiceItemIds.has(s.itemId))
        .map((s) => s.itemName || s.itemId);
      if (missing.length) {
        issues.push(`Service missing: ${missing.join(", ")}`);
      }
    }
  } else if (!args.plan.serviceNames?.length) {
    issues.push("No services");
  }
  return issues;
}

const bulkRecurringClientSchema = z.object({
  receivableId: z.string().trim().min(1, "Select the clients again."),
  monthlyAmount: z.coerce.number().finite().positive("Enter the monthly amount for every client."),
  previousBalance: z.coerce.number().finite().min(0, "Previous balance cannot be negative.").default(0),
  billingDay: z.coerce.number().int().min(1).max(28).default(1),
  isLastDayOfMonth: z.boolean().default(false),
  serviceNames: z
    .array(z.string().trim().min(1).max(200))
    .min(1, "Add at least one service for every client."),
  taxId: z.string().trim().max(20).default(""),
  contactEmail: z.string().trim().max(200).default(""),
  contactPhone: z.string().trim().max(80).default(""),
});

/** Pending Cash → Add to recurring. Each client becomes one Collections-mode plan. */
export const bulkRecurringFromReceivablesSchema = z
  .object({
    clients: z
      .array(bulkRecurringClientSchema)
      .min(1, "Select at least one client.")
      .max(200, "Add up to 200 clients at a time."),
    startDate: z.string().trim().regex(ISO_DATE_RE, "Enter a valid start date."),
    endDate: z
      .union([z.string().trim().regex(ISO_DATE_RE, "Enter a valid end date."), z.literal(""), z.null()])
      .optional()
      .transform((value) => (value && value.length > 0 ? value : null)),
    status: z.enum(["active", "paused"]).default("active"),
    sendEmailOnPost: z.boolean().default(false),
    sendWhatsAppOnPost: z.boolean().default(false),
  })
  .superRefine((data, ctx) => {
    if (data.endDate && data.endDate < data.startDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["endDate"],
        message: "End date must be on or after the start date.",
      });
    }
    data.clients.forEach((client, index) => {
      const taxDigits = client.taxId.replace(/[\s-]/g, "");
      if (taxDigits && !/^(\d{7}|\d{13})$/.test(taxDigits)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["clients", index, "taxId"],
          message: "CNIC must be 13 digits and NTN 7 digits.",
        });
      }
      if (data.sendEmailOnPost && !isValidEmail(client.contactEmail)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["clients", index, "contactEmail"],
          message: "Enter a valid email for every client, or turn off email.",
        });
      }
      if (data.sendWhatsAppOnPost && !isValidPhone(client.contactPhone)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["clients", index, "contactPhone"],
          message: "Enter a valid WhatsApp number for every client, or turn off WhatsApp.",
        });
      }
    });
  });

export type BulkRecurringFromReceivablesParsed = z.infer<typeof bulkRecurringFromReceivablesSchema>;
