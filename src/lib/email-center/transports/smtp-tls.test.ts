import { describe, expect, it } from "vitest";
import type SMTPTransport from "nodemailer/lib/smtp-transport";
import { sendViaSmtp, type SmtpCredentials, type SmtpMessage } from "./smtp";

const MESSAGE: SmtpMessage = {
  from: "ops@acme.pk",
  replyTo: "",
  to: ["client@example.com"],
  cc: [],
  bcc: [],
  subject: "Test",
  html: "<p>Hi</p>",
  attachments: [],
  headers: {},
};

/** Captures the nodemailer options, then fails the send so no network call is made. */
async function optionsFor(credentials: SmtpCredentials): Promise<SMTPTransport.Options> {
  let captured: SMTPTransport.Options | null = null;
  await sendViaSmtp(credentials, MESSAGE, {
    createTransportImpl: (opts) => {
      captured = opts;
      return {
        sendMail: async () => {
          throw new Error("captured");
        },
        close: () => undefined,
      } as unknown as ReturnType<typeof import("nodemailer").createTransport>;
    },
  }).catch(() => undefined);
  if (!captured) throw new Error("transport was not created");
  return captured;
}

const BASE = { host: "smtp.acme.com", username: "mailer", password: "pw" };

describe("SMTP TLS choice", () => {
  it("uses STARTTLS on port 587 when no TLS flag is stored", async () => {
    expect((await optionsFor({ ...BASE, port: 587 })).secure).toBe(false);
  });

  it("uses implicit TLS on port 587 when the stored TLS flag is on", async () => {
    expect((await optionsFor({ ...BASE, port: 587, secure: true })).secure).toBe(true);
  });

  it("forces implicit TLS on port 465 even when the stored flag is off", async () => {
    expect((await optionsFor({ ...BASE, port: 465, secure: false })).secure).toBe(true);
    expect((await optionsFor({ ...BASE, port: 465 })).secure).toBe(true);
  });
});
