/**
 * Default transport wiring for the gateway. Adapts the three transports to the
 * shared Transport_ interface from contracts.ts.
 */

import type { ResolvedSendCredentials, Transport_ } from "../contracts";
import type { GatewayTransports } from "../engine/gateway";
import { sendViaGmail, type GmailCredentials, type SendViaGmailOptions } from "./gmail";
import { sendViaResend, type SendViaResendOptions } from "./resend";
import { sendViaSmtp, type SmtpCredentials, type SendViaSmtpOptions } from "./smtp";

export type CreateGatewayTransportsOptions = {
  resend?: SendViaResendOptions;
  smtp?: SendViaSmtpOptions;
  gmail?: SendViaGmailOptions;
};

type ResendCred = Extract<ResolvedSendCredentials, { transport: "resend" }>;
type SmtpCred = Extract<ResolvedSendCredentials, { transport: "smtp" }>;
type GmailCred = Extract<ResolvedSendCredentials, { transport: "gmail" }>;

export function createGatewayTransports(
  options: CreateGatewayTransportsOptions = {},
): GatewayTransports {
  const resend: Transport_<ResendCred> = {
    transport: "resend",
    send: async (input) => {
      const result = await sendViaResend(
        {
          apiKeys: input.credentials.apiKeys,
          from: input.from,
          replyTo: input.replyTo,
          to: input.to,
          cc: input.cc,
          bcc: input.bcc,
          subject: input.subject,
          html: input.html,
          text: input.text,
          attachments: input.attachments,
          headers: input.headers,
          idempotencyKey: input.idempotencyKey,
        },
        options.resend,
      );
      return {
        providerMessageId: result.providerMessageId,
        rfcMessageId: result.rfcMessageId ?? "",
      };
    },
  };

  const smtp: Transport_<SmtpCred> = {
    transport: "smtp",
    send: (input) => {
      const credentials: SmtpCredentials = {
        host: input.credentials.host,
        port: input.credentials.port,
        username: input.credentials.username,
        password: input.credentials.password,
        ...(input.credentials.secure === true ? { secure: true } : {}),
      };
      return sendViaSmtp(
        credentials,
        {
          from: input.from,
          replyTo: input.replyTo,
          to: input.to,
          cc: input.cc,
          bcc: input.bcc,
          subject: input.subject,
          html: input.html,
          text: input.text,
          attachments: input.attachments,
          headers: input.headers,
        },
        options.smtp,
      );
    },
  };

  const gmail: Transport_<GmailCred> = {
    transport: "gmail",
    send: (input) => {
      const credentials: GmailCredentials = {
        accountEmail: input.credentials.accountEmail,
        accessToken: input.credentials.accessToken,
      };
      return sendViaGmail(
        credentials,
        {
          // Gmail sends from the connected Google account. The company sender is not a Gmail address.
          from: credentials.accountEmail,
          replyTo: input.replyTo,
          to: input.to,
          cc: input.cc,
          bcc: input.bcc,
          subject: input.subject,
          html: input.html,
          text: input.text,
          attachments: input.attachments,
          headers: input.headers,
        },
        options.gmail,
      );
    },
  };

  return { resend, smtp, gmail };
}
