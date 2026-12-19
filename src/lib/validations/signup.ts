import { z } from "zod";
import { newPasswordSchema } from "@/lib/password-policy";
import { parsePkMobile } from "@/lib/phone-pk";

export const signupSchema = z.object({
  name: z.string().trim().min(2, "Enter your full name"),
  companyName: z.string().trim().min(2, "Enter your company name"),
  address: z.string().trim().min(5, "Business address is required for FBR invoicing"),
  province: z.string().trim().min(2, "Province is required"),
  ntn: z
    .string()
    .trim()
    .min(7, "NTN is required")
    .regex(/^\d{7}(-\d)?$/, "Enter a valid NTN (e.g. 1234567-8)"),
  strn: z
    .string()
    .trim()
    .refine((value) => !value || /^\d{13}$/.test(value), "STRN must be 13 digits"),
  email: z.string().trim().email("Enter a valid email address"),
  phone: z
    .string()
    .trim()
    .optional()
    .superRefine((value, ctx) => {
      const parsed = parsePkMobile(value);
      if (!parsed.ok) {
        ctx.addIssue({ code: "custom", message: parsed.message });
      }
    }),
  password: newPasswordSchema,
});

export type SignupInput = z.infer<typeof signupSchema>;

export const signupOtpSchema = z.object({
  otp: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Enter the 6-digit verification code"),
});
