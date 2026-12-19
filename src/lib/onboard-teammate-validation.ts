import { isPasswordPolicyMet } from "@/lib/password-policy";
import { parsePkMobile } from "@/lib/phone-pk";

/** Fields on the "Onboard teammate" card and its invite dialog, in the order focus moves through them. */
export type OnboardField = "email" | "name" | "password" | "confirm" | "phone" | "modules";

/** Fields the server can point at. The password confirmation is checked only in the browser. */
export type OnboardServerField = Exclude<OnboardField, "confirm">;

export type OnboardErrors = Partial<Record<OnboardField, string>>;

export const ONBOARD_FIELD_ORDER: readonly OnboardField[] = [
  "email",
  "name",
  "password",
  "confirm",
  "phone",
  "modules",
];

export const ONBOARD_NAME_MAX_LENGTH = 80;
export const ONBOARD_EMAIL_MAX_LENGTH = 254;
export const ONBOARD_SEAT_FULL_MESSAGE =
  "Your team allowance is full. Remove a teammate or ask your platform admin to raise the limit before adding more.";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Shape check for a single email address. Ownership and uniqueness are checked on the server. */
export function isValidEmailAddress(value: string | null | undefined): boolean {
  const email = (value ?? "").trim();
  return email.length > 0 && email.length <= ONBOARD_EMAIL_MAX_LENGTH && EMAIL_PATTERN.test(email);
}

export type OnboardDraft = {
  /** "create" = account made now with a temporary password; "invite" = email invitation. */
  mode: "create" | "invite";
  email: string;
  name: string;
  password: string;
  confirm: string;
  phone: string;
  moduleIds: string[];
  /** True when the module picker is on screen and a staff teammate needs at least one module. */
  requiresModules: boolean;
  /** Lowercased emails of accounts already in this company, used for an immediate duplicate hint. */
  existingEmails: ReadonlySet<string>;
  /** Lowercased emails with a live (pending, unexpired) invitation. Checked in invite mode only. */
  pendingInviteEmails?: ReadonlySet<string>;
};

export function validateOnboardDraft(draft: OnboardDraft): OnboardErrors {
  const errors: OnboardErrors = {};

  const email = draft.email.trim();
  if (!email) {
    errors.email = "Enter the teammate's email address.";
  } else if (!isValidEmailAddress(email)) {
    errors.email = "Enter a valid email address, like name@company.com.";
  } else if (draft.existingEmails.has(email.toLowerCase())) {
    errors.email = "An account with this email already exists.";
  } else if (draft.mode === "invite" && draft.pendingInviteEmails?.has(email.toLowerCase())) {
    errors.email = "An invitation is already pending for this email. Copy its link or revoke it first.";
  }

  if (draft.mode === "create") {
    const name = draft.name.trim();
    if (!name) {
      errors.name = "Enter the teammate's display name.";
    } else if (name.length > ONBOARD_NAME_MAX_LENGTH) {
      errors.name = `Keep the name under ${ONBOARD_NAME_MAX_LENGTH} characters.`;
    }

    if (!draft.password) {
      errors.password = "Create a temporary password for the teammate.";
    } else if (!isPasswordPolicyMet(draft.password)) {
      errors.password = "Use at least 8 characters with a letter and a number.";
    }

    if (!draft.confirm) {
      errors.confirm = "Re-enter the password to confirm it.";
    } else if (draft.confirm !== draft.password) {
      errors.confirm = "Passwords do not match.";
    }
  } else {
    const parsedPhone = parsePkMobile(draft.phone);
    if (!parsedPhone.ok) {
      errors.phone = parsedPhone.message;
    }
  }

  if (draft.requiresModules && draft.moduleIds.length === 0) {
    errors.modules = "Choose at least one module for this teammate.";
  }

  return errors;
}

export function hasOnboardErrors(errors: OnboardErrors): boolean {
  return ONBOARD_FIELD_ORDER.some((field) => Boolean(errors[field]));
}

export function firstInvalidOnboardField(errors: OnboardErrors): OnboardField | undefined {
  return ONBOARD_FIELD_ORDER.find((field) => Boolean(errors[field]));
}

/**
 * Errors the user should see right now. A field shows its error once it has been left (blurred),
 * or for every field after a submit attempt, so typing never starts with a red wall of messages.
 */
export function visibleOnboardErrors(
  errors: OnboardErrors,
  touched: Partial<Record<OnboardField, boolean>>,
  submitted: boolean,
): OnboardErrors {
  const visible: OnboardErrors = {};
  for (const field of ONBOARD_FIELD_ORDER) {
    const message = errors[field];
    if (message && (submitted || touched[field])) visible[field] = message;
  }
  return visible;
}
