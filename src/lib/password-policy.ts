import { z } from "zod";

export const PASSWORD_POLICY_MESSAGE =
  "New password must be at least 8 characters and include a letter and a number.";

export type PasswordRequirements = {
  minLength: boolean;
  hasLetter: boolean;
  hasNumber: boolean;
};

export type PasswordStrengthLabel = "empty" | "weak" | "fair" | "good" | "strong";

export function getPasswordRequirements(value: string): PasswordRequirements {
  return {
    minLength: value.length >= 8,
    hasLetter: /[A-Za-z]/.test(value),
    hasNumber: /\d/.test(value),
  };
}

export function isPasswordPolicyMet(value: string): boolean {
  const req = getPasswordRequirements(value);
  return req.minLength && req.hasLetter && req.hasNumber;
}

export function analyzePassword(value: string) {
  const requirements = getPasswordRequirements(value);
  const met = requirements.minLength && requirements.hasLetter && requirements.hasNumber;
  return {
    requirements,
    met,
    message: PASSWORD_POLICY_MESSAGE,
  };
}

export function scorePasswordStrength(value: string): 0 | 1 | 2 | 3 | 4 {
  if (!value) return 0;
  let score = 0;
  if (value.length >= 8) score += 1;
  if (value.length >= 12) score += 1;
  if (/[a-z]/.test(value) && /[A-Z]/.test(value)) score += 1;
  if (/\d/.test(value)) score += 1;
  if (/[^A-Za-z0-9]/.test(value)) score += 1;
  return Math.min(4, Math.max(1, score)) as 1 | 2 | 3 | 4;
}

export function strengthLabelForScore(score: 0 | 1 | 2 | 3 | 4): PasswordStrengthLabel {
  if (score === 0) return "empty";
  if (score === 1) return "weak";
  if (score === 2) return "fair";
  if (score === 3) return "good";
  return "strong";
}

export function getPasswordStrength(value: string) {
  const score = scorePasswordStrength(value);
  return { score, label: strengthLabelForScore(score) };
}

export const newPasswordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .regex(/[A-Za-z]/, "Password must include a letter")
  .regex(/\d/, "Password must include a number");

export function validateNewPassword(value: string): string | null {
  const parsed = newPasswordSchema.safeParse(value);
  if (parsed.success) return null;
  return parsed.error.issues[0]?.message ?? PASSWORD_POLICY_MESSAGE;
}

export const PASSWORD_SAME_AS_CURRENT_MESSAGE = "New password must be different from your current password.";
