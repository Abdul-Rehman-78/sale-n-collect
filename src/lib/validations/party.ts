import { z } from "zod";
import {
  formatCnicInputAsYouType,
  formatStrnInputAsYouType,
  normalizeNtn,
  validateCnic,
  validateNtn,
  validateStrn,
} from "@/lib/format";
import { partyPhoneLengthIssue } from "@/lib/phone-pk";
import { isValidEmail } from "@/lib/document-email/recipients";
import { invalidPartyEmails, MAX_PARTY_EMAILS } from "@/lib/party-emails";

/**
 * Tax-number rules printed on Pakistani invoices:
 * - NTN is 7 digits. A printed check digit after the hyphen (1234567-8) is dropped.
 * - An individual's NTN is their 13-digit CNIC, so a 13-digit value typed in the NTN field moves to the CNIC field.
 * - CNIC is written XXXXX-XXXXXXX-X.
 * - STRN is 13 digits printed as XX-XX-XXXX-XXX-XX.
 */
function prepareTaxIds(input: unknown) {
  if (!input || typeof input !== "object") return input;
  const row = input as Record<string, unknown>;
  const text = (key: string) => (row[key] == null ? "" : String(row[key]).trim());

  let ntn = text("ntn");
  let cnic = text("cnic");
  const ntnDigits = ntn.replace(/\D/g, "");
  if (ntnDigits.length === 13 && /^[\d-]+$/.test(ntn)) {
    // With a CNIC already in the CNIC field, leave the NTN as typed so validation reports the conflict.
    if (!cnic) {
      cnic = ntnDigits;
      ntn = "";
    }
  } else if (ntn) {
    ntn = normalizeNtn(ntn);
  }

  const cnicDigits = cnic.replace(/\D/g, "");
  if (cnicDigits.length === 13) cnic = formatCnicInputAsYouType(cnicDigits);

  const strnDigits = text("strn").replace(/\D/g, "");
  const strn = strnDigits.length === 13 ? formatStrnInputAsYouType(strnDigits) : text("strn");

  return { ...row, ntn, cnic, strn };
}

const monthlyRentSchema = z.preprocess(
  (value) => {
    if (value === undefined) return undefined;
    if (value === null) return null;
    if (typeof value === "string") {
      const cleaned = value.replace(/,/g, "").trim();
      if (cleaned === "") return null;
      const parsed = Number(cleaned);
      return Number.isFinite(parsed) ? Math.round(parsed * 100) / 100 : value;
    }
    if (typeof value === "number") {
      return Number.isFinite(value) ? Math.round(value * 100) / 100 : value;
    }
    return value;
  },
  z
    .number({ message: "Monthly rent must be a valid number" })
    .min(0, "Monthly rent cannot be negative")
    .max(1_000_000_000, "Monthly rent is too large")
    .nullable()
    .optional(),
);

const partyBaseSchema = z
  .object({
    kind: z.enum(["customer", "vendor"]),
    name: z.string().trim().min(1, "Name is required"),
    nameUr: z.string().trim().max(300).default(""),
    contactName: z.string().trim().max(150).default(""),
    ntn: z.string().trim(),
    strn: z.string().trim(),
    phone: z.string().trim(),
    email: z.string().trim().max(254).optional().default(""),
    additionalEmails: z.array(z.string().trim().max(254)).max(MAX_PARTY_EMAILS - 1).optional().default([]),
    address: z.string().trim(),
    registrationType: z.enum(["Registered", "Unregistered"]).default("Registered"),
    cnic: z.string().trim().optional(),
    province: z.string().trim().optional(),
    houseNo: z.string().trim().max(100, "Property number must be 100 characters or fewer").optional(),
    meterNo: z.string().trim().max(100, "Meter No. / Type must be 100 characters or fewer").optional(),
    monthlyRent: monthlyRentSchema,
    requireFbr: z.boolean().optional(),
  })
  .superRefine((data, ctx) => {
    const cnic = data.cnic?.trim() || "";
    const registrationType = data.registrationType === "Unregistered" ? "Unregistered" : "Registered";

    if (/^\d{13}$/.test(data.ntn.replace(/-/g, ""))) {
      ctx.addIssue({
        code: "custom",
        message: "NTN is 7 digits. Enter a 13-digit CNIC in the CNIC field.",
        path: ["ntn"],
      });
    }

    if (registrationType === "Registered") {
      if (data.requireFbr && !data.ntn && !cnic) {
        ctx.addIssue({
          code: "custom",
          message: "NTN or CNIC is required for registered buyers",
          path: ["ntn"],
        });
      }
      if (data.ntn && !validateNtn(data.ntn)) {
        ctx.addIssue({
          code: "custom",
          message: "Invalid NTN format (e.g. 1234567)",
          path: ["ntn"],
        });
      }
    }

    if (cnic && !validateCnic(cnic)) {
      ctx.addIssue({
        code: "custom",
        message: "CNIC must be 13 digits",
        path: ["cnic"],
      });
    }

    if (data.requireFbr) {
      if (!data.address) {
        ctx.addIssue({ code: "custom", message: "Address is required for FBR invoicing", path: ["address"] });
      }
      if (!data.province) {
        ctx.addIssue({ code: "custom", message: "Province is required for FBR invoicing", path: ["province"] });
      }
    }

    const phoneIssue = partyPhoneLengthIssue(data.phone);
    if (phoneIssue) {
      ctx.addIssue({ code: "custom", message: phoneIssue, path: ["phone"] });
    }

    if (data.email && !isValidEmail(data.email)) {
      ctx.addIssue({
        code: "custom",
        message: "Enter a valid email address",
        path: ["email"],
      });
    }
    const badExtra = invalidPartyEmails(data.additionalEmails);
    if (badExtra.length > 0) {
      ctx.addIssue({
        code: "custom",
        message: `Enter a valid email address: ${badExtra[0]}`,
        path: ["additionalEmails"],
      });
    }

    if (!validateStrn(data.strn)) {
      ctx.addIssue({
        code: "custom",
        message: "STRN must be 13 digits when provided",
        path: ["strn"],
      });
    }
  });

export const partySchema = z.preprocess(prepareTaxIds, partyBaseSchema);

export type PartyInput = z.infer<typeof partySchema>;
