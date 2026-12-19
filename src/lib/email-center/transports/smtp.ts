/**
 * SMTP transport through nodemailer. Port 465 uses implicit TLS, others STARTTLS.
 */

import nodemailer, { type Transporter } from "nodemailer";
import type SMTPTransport from "nodemailer/lib/smtp-transport";
import type { EmailAttachment } from "../contracts";

export type SmtpCredentials = {
  host: string;
  port: number;
  username: string;
  password: string;
  /** Implicit TLS when true. Port 465 always uses implicit TLS. */
  secure?: boolean;
};

export type SmtpMessage = {
  from: string;
  replyTo: string;
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  html: string;
  text?: string;
  attachments: EmailAttachment[];
  headers: Record<string, string>;
};

export type SendViaSmtpOptions = {
  /** Injected for tests. Defaults to nodemailer.createTransport. */
  createTransportImpl?: (options: SMTPTransport.Options) => Transporter;
};

export type SendViaSmtpResult = {
  providerMessageId: string;
  rfcMessageId: string;
};

export function toNodemailerAttachments(attachments: EmailAttachment[]) {
  return attachments.map((attachment) => ({
    filename: attachment.filename,
    content: Buffer.from(attachment.contentBase64, "base64"),
    ...(attachment.contentType ? { contentType: attachment.contentType } : {}),
    ...(attachment.contentId ? { cid: attachment.contentId } : {}),
  }));
}

export async function sendMailViaTransporter(
  transporter: Transporter,
  message: SmtpMessage,
): Promise<SendViaSmtpResult> {
  try {
    const info = await transporter.sendMail({
      from: message.from,
      ...(message.replyTo ? { replyTo: message.replyTo } : {}),
      to: message.to,
      ...(message.cc.length > 0 ? { cc: message.cc } : {}),
      ...(message.bcc.length > 0 ? { bcc: message.bcc } : {}),
      subject: message.subject,
      html: message.html,
      ...(message.text?.trim() ? { text: message.text.trim() } : {}),
      attachments: toNodemailerAttachments(message.attachments),
      ...(Object.keys(message.headers).length > 0 ? { headers: message.headers } : {}),
    });
    const messageId = typeof info.messageId === "string" ? info.messageId : "";
    return { providerMessageId: messageId, rfcMessageId: messageId };
  } finally {
    transporter.close();
  }
}

export async function sendViaSmtp(
  credentials: SmtpCredentials,
  message: SmtpMessage,
  options: SendViaSmtpOptions = {},
): Promise<SendViaSmtpResult> {
  const create =
    options.createTransportImpl ?? ((opts: SMTPTransport.Options) => nodemailer.createTransport(opts));
  const transporter = create({
    host: credentials.host,
    port: credentials.port,
    secure: credentials.secure === true || credentials.port === 465,
    auth: { user: credentials.username, pass: credentials.password },
  });
  return sendMailViaTransporter(transporter, message);
}
