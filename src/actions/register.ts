"use server";

/** Legacy company-registration invitations (AppSetting queue) — retired. */

export type InvitationDetails = { ok: false; message: string };

export async function getInvitationDetails(token: string): Promise<InvitationDetails> {
  void token;
  return {
    ok: false,
    message:
      "This registration link no longer creates a company. Ask the platform team for a new company setup or sign in if you already have an account.",
  };
}

export type RegistrationField = "name" | "password";

export type CompleteRegistrationResult = { ok: false; message: string };

export async function completeInvitedRegistration(input: {
  token: string;
  name: string;
  companyName: string;
  address: string;
  province: string;
  ntn: string;
  strn?: string;
  password: string;
}): Promise<CompleteRegistrationResult> {
  void input;
  return {
    ok: false,
    message:
      "This registration link no longer creates a company. Ask the platform team for a new company setup.",
  };
}
