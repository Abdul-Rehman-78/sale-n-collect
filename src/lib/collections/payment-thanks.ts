import "server-only";

import { billingDryRunActive, providerTransportFailure } from "@/lib/collections/whatsapp-billing/provider";
import { resolveCompanyForTenant } from "@/lib/company-context";
import { db } from "@/lib/db";
import { parsePkMobile } from "@/lib/phone-pk";
import { outstandingOf } from "@/lib/collections/status";
import { getSupabaseServiceRole } from "@/lib/supabase/server";
import { mapWhatsAppErrorCode } from "@/lib/whatsapp/client";
import { resolveCompanyWhatsAppSendingAccount } from "@/lib/whatsapp/company-connection";
import { recordBusinessSend } from "@/lib/whatsapp/inbox/record-outbound";
import { freeFormConversionAllowed } from "@/lib/whatsapp/inbox/types";
import { buildDynamicPaymentReply } from "@/lib/whatsapp/ai/payment-proof-rules";
import { resolveCustomerLanguage, type CustomerLanguage } from "@/lib/whatsapp/ai/customer-text";
import {
  getMetaMessageTemplateDefinition,
  getMetaTemplateApproval,
  getMetaTemplateForWaba,
} from "@/lib/whatsapp/meta-message-templates";
import { WHATSAPP_GRAPH_API_BASE, whatsAppSkipMessage } from "@/lib/whatsapp/platform-account";
import {
  buildPaymentThanksPayload,
  fillPaymentThanksBody,
  getWhatsAppTemplateName,
  paymentThanksBodyHasInvoice,
  paymentThanksTemplateKind,
  paymentThanksVariant,
  type PaymentThanksLanguage,
  type PaymentThanksVariant,
} from "@/lib/whatsapp/templates";

export const PAYMENT_THANKS_TRIGGER = "payment_thanks";

export function paymentThanksCycleKey(paymentId: string): string {
  return `payment-thanks:${paymentId}`;
}

export type PaymentThanksResult = { status: "sent" | "failed" | "skipped"; error?: string };

function isUniqueViolation(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return message.includes("23505") || /duplicate key/i.test(message);
}

function logThanks(event: string, data: Record<string, unknown>): void {
  console.log(JSON.stringify({ event: `payment_thanks_${event}`, at: new Date().toISOString(), ...data }));
}

function errInfo(error: unknown): { name: string; message: string; cause?: string } {
  if (!(error instanceof Error)) return { name: "unknown", message: String(error) };
  const cause = (error as { cause?: unknown }).cause;
  return {
    name: error.name,
    message: error.message,
    ...(cause ? { cause: cause instanceof Error ? `${cause.name}: ${cause.message}` : String(cause) } : {}),
  };
}

function stored(value: string): string {
  return value.replace(/bearer\s+\S+/gi, "bearer [redacted]").slice(0, 300);
}

/**
 * Thank-you after a confirmed collection payment. One message per payment id.
 * Never throws: a failed or skipped send is recorded in WhatsApp history only.
 */
export async function sendPaymentThanks(args: {
  tenantId: string;
  receivableId: string;
  paymentId: string;
  /** Amount received in this payment, not the invoice total. */
  amount: number;
  triggeredBy?: string;
  createdBy?: string | null;
  retry?: boolean;
  /** Overrides the language read from the customer's recent WhatsApp messages. */
  language?: CustomerLanguage;
  /** Number used for this send instead of the saved contact. Nothing is saved by it. */
  phoneOverride?: string;
  fetchImpl?: typeof fetch;
}): Promise<PaymentThanksResult> {
  try {
    return await run(args);
  } catch (error) {
    console.error("payment_thanks_failed", JSON.stringify(errInfo(error)));
    return { status: "failed", error: "Could not send the thank-you message." };
  }
}

/**
 * The language the customer writes in, read from their recent inbound WhatsApp messages: English, Roman Urdu
 * (`ur`) or Arabic-script Urdu (`ur-ar`). Anything unclear stays English.
 */
export async function detectConversationLanguage(conversationId: string): Promise<CustomerLanguage> {
  const res = await getSupabaseServiceRole()
    .from("WhatsAppInboxMessage")
    .select("direction,payload,createdAt")
    .eq("conversationId", conversationId)
    .eq("direction", "inbound")
    .order("createdAt", { ascending: false })
    .limit(8);
  const history = ((res.data ?? []) as Array<{ direction: string; payload: { text?: string; caption?: string } | null }>)
    .map((row) => ({ direction: row.direction, text: row.payload?.text ?? row.payload?.caption ?? "" }))
    .filter((row) => row.text.trim())
    .reverse();
  const latest = history.at(-1);
  return latest ? resolveCustomerLanguage(latest.text ?? "", history) : "en";
}

async function run(args: Parameters<typeof sendPaymentThanks>[0]): Promise<PaymentThanksResult> {
  const receivable = await db.receivable.findFirst({ where: { tenantId: args.tenantId, id: args.receivableId } });
  if (!receivable || receivable.deletedAt) return { status: "skipped", error: "Receivable not found." };

  const cycleKey = paymentThanksCycleKey(args.paymentId);
  const now = new Date().toISOString();
  const phone = parsePkMobile(args.phoneOverride?.trim() || receivable.contactPhone);

  let skip = "";
  if (receivable.doNotMessage) skip = "This party opted out.";
  else if (!phone.ok || phone.blank) skip = "No valid WhatsApp number.";

  let messageId: string;
  const prior = await db.whatsAppBillingMessage.findFirst({
    where: { tenantId: args.tenantId, receivableId: receivable.id, cycleKey },
  });
  if (prior) {
    if (!args.retry || prior.status !== "failed") {
      return { status: "skipped", error: "Thank-you already sent for this payment." };
    }
    const claimed = await db.whatsAppBillingMessage.updateManyReturning({
      where: { id: prior.id, status: "failed" },
      data: { status: skip ? "failed" : "queued", error: skip, phone: phone.ok && !phone.blank ? phone.e164 : prior.phone },
    });
    if (!claimed.length) return { status: "skipped", error: "This message is already being processed." };
    messageId = prior.id;
  } else {
    try {
      const created = await db.whatsAppBillingMessage.create({
        data: {
          tenantId: args.tenantId,
          receivableId: receivable.id,
          phone: phone.ok && !phone.blank ? phone.e164 : "",
          templateId: null,
          automationId: null,
          providerMessageId: "",
          status: skip ? "failed" : "queued",
          error: skip,
          cycleKey,
          trigger: PAYMENT_THANKS_TRIGGER,
          triggeredBy: args.triggeredBy ?? "Payment confirmed",
          createdBy: args.createdBy ?? null,
          partyName: receivable.partyName,
          invoiceNo: receivable.referenceNo,
          balanceAmount: outstandingOf({ amountTotal: Number(receivable.amountTotal), amountPaid: Number(receivable.amountPaid) }),
          documentKind: "payment_thanks",
          sentAt: null,
          deliveredAt: null,
          readAt: null,
          createdAt: now,
        },
      });
      messageId = created.id;
    } catch (error) {
      if (isUniqueViolation(error)) return { status: "skipped", error: "Thank-you already sent for this payment." };
      throw error;
    }
  }
  if (skip) return { status: "skipped", error: skip };

  const fail = async (error: string, status: "failed" | "skipped" = "failed"): Promise<PaymentThanksResult> => {
    logThanks("fail", { tenantId: args.tenantId, paymentId: args.paymentId, messageId, status, error });
    await db.whatsAppBillingMessage.update({ where: { id: messageId }, data: { status: "failed", error: stored(error) } });
    return { status, error };
  };

  if (process.env.WHATSAPP_BILLING_DRY_RUN === "true") {
    if (!billingDryRunActive()) return fail("WhatsApp billing dry run is disabled in production.");
    await db.whatsAppBillingMessage.update({
      where: { id: messageId },
      data: { status: "sent", providerMessageId: `dryrun_${crypto.randomUUID()}`, sentAt: new Date().toISOString() },
    });
    return { status: "sent" };
  }

  const fetchImpl = args.fetchImpl ?? fetch;
  const account = await resolveCompanyWhatsAppSendingAccount(args.tenantId);
  if (account.status !== "ready") return fail(whatsAppSkipMessage(account.reason), "skipped");

  const toE164 = phone.ok && !phone.blank ? phone.e164 : "";
  const recipientDigits = toE164.replace(/^\+/, "");
  const remainingBalance = outstandingOf({
    amountTotal: Number(receivable.amountTotal),
    amountPaid: Number(receivable.amountPaid),
  });

  type ConvRow = { id?: string; lastInboundAt?: string | null };
  let conv = null as ConvRow | null;
  let customerLanguage: CustomerLanguage = args.language ?? "en";
  if (!args.fetchImpl && process.env.VITEST !== "true" && recipientDigits) {
    try {
      const convRes = await getSupabaseServiceRole()
        .from("WhatsAppConversation")
        .select("id,lastInboundAt")
        .eq("tenantId", args.tenantId)
        .eq("phoneNumberId", account.phoneNumberId)
        .eq("recipient", recipientDigits)
        .maybeSingle();
      conv = convRes.data as ConvRow | null;
      if (!args.language && conv?.id) customerLanguage = await detectConversationLanguage(conv.id);
    } catch (error) {
      logThanks("language_lookup_error", { tenantId: args.tenantId, paymentId: args.paymentId, ...errInfo(error) });
    }
  }

  // When the company's own WhatsApp account has an open 24h customer-care window with this client,
  // send a dynamic full/partial thank-you as free-form text ($0 Meta fee, shows remaining balance if partial).
  if (account.source === "own" && !args.fetchImpl && process.env.VITEST !== "true" && recipientDigits) {
    try {
      const sb = getSupabaseServiceRole();
      if (conv?.id && freeFormConversionAllowed(conv.lastInboundAt ?? null)) {
        const company = await resolveCompanyForTenant(args.tenantId).catch(() => null);
        const dynamicText = buildDynamicPaymentReply({
          customerName: receivable.partyName,
          companyName: company?.name?.trim() || "our company",
          amountPaid: args.amount,
          remainingBalance,
          invoiceNo: receivable.referenceNo,
          language: customerLanguage,
        });
        const freeResponse = await fetchImpl(`${WHATSAPP_GRAPH_API_BASE}/${account.phoneNumberId}/messages`, {
          method: "POST",
          headers: { Authorization: `Bearer ${account.accessToken}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            to: recipientDigits,
            type: "text",
            text: { body: dynamicText },
          }),
          signal: AbortSignal.timeout(15_000),
        });
        const freeBody = (await freeResponse.json().catch(() => ({}))) as {
          messages?: Array<{ id?: string }>;
          error?: { code?: number };
        };
        const freeWamid = freeBody.messages?.[0]?.id?.trim();
        if (freeResponse.ok && !freeBody.error && freeWamid) {
          const sentAt = new Date().toISOString();
          await db.whatsAppBillingMessage.update({
            where: { id: messageId },
            data: { status: "sent", providerMessageId: freeWamid, sentAt },
          });
          await Promise.all([
            sb.from("WhatsAppInboxMessage").insert({
              tenantId: args.tenantId,
              phoneNumberId: account.phoneNumberId,
              conversationId: conv.id,
              providerMessageId: freeWamid,
              requestId: crypto.randomUUID(),
              direction: "outbound",
              status: "sent",
              payload: {
                type: "text",
                text: dynamicText,
                source: "human-payment-thanks",
                paymentId: args.paymentId,
                receivableId: receivable.id,
              },
            }),
            sb
              .from("WhatsAppConversation")
              .update({ preview: dynamicText.slice(0, 180), lastMessageAt: sentAt })
              .eq("tenantId", args.tenantId)
              .eq("id", conv.id),
          ]).catch(() => undefined);
          logThanks("sent_free_form", { tenantId: args.tenantId, paymentId: args.paymentId, wamid: freeWamid });
          return { status: "sent" };
        }
        logThanks("free_form_rejected", {
          tenantId: args.tenantId,
          paymentId: args.paymentId,
          httpStatus: freeResponse.status,
          code: freeBody.error?.code,
        });
      }
    } catch (error) {
      logThanks("free_form_error", { tenantId: args.tenantId, paymentId: args.paymentId, ...errInfo(error) });
      const name = error instanceof Error ? error.name : "";
      // A timeout has no response: Meta may already have accepted the text. Sending the template now
      // could deliver two thank-yous, so stop here and let the user retry from Delivery history.
      if (name === "AbortError" || name === "TimeoutError") {
        return fail("WhatsApp did not confirm this send. It may already have been accepted.");
      }
      /* Otherwise fall back cleanly to approved erp_payment_thanks template */
    }
  }

  // `erp_payment_thanks` is the fully settled wording and `erp_payment_thanks_partial` the partial one. Urdu is the
  // same name in language `ur`. While Meta still serves the old amount-only body of `erp_payment_thanks`, that
  // shape is sent for either outcome.
  const variant = paymentThanksVariant(remainingBalance);
  const lookup = async (name: string, language: PaymentThanksLanguage) =>
    account.source === "own" && account.wabaId
      ? getMetaTemplateForWaba({ templateName: name, wabaId: account.wabaId, accessToken: account.accessToken, language, fetchImpl })
      : Promise.all([getMetaTemplateApproval(name, language), getMetaMessageTemplateDefinition(name, language)]).then(
          ([approval, definition]) => ({ approval, definition }),
        );
  let templateName = getWhatsAppTemplateName(paymentThanksTemplateKind(variant));
  let useVariant: PaymentThanksVariant | undefined = variant;
  let templateLanguage: PaymentThanksLanguage = "en";
  const matchesLanguage = (
    res: Awaited<ReturnType<typeof lookup>>,
    lang: PaymentThanksLanguage,
  ): boolean => {
    if (res.approval.state !== "approved") return false;
    const raw = (res.definition?.language ?? res.approval.language ?? "").toLowerCase().replace("_", "-");
    return !raw || raw === lang || raw.startsWith(`${lang}-`);
  };

  let live: Awaited<ReturnType<typeof lookup>> | null = null;
  // Check Urdu first when the customer writes in Urdu, avoiding an unnecessary English lookup.
  if (customerLanguage === "ur-ar") {
    const urdu = await lookup(templateName, "ur");
    const urduLang = (urdu.definition?.language ?? urdu.approval.language ?? "").toLowerCase().replace("_", "-");
    if (urdu.approval.state === "approved" && (urduLang === "ur" || urduLang.startsWith("ur-"))) {
      live = urdu;
      templateLanguage = "ur";
    }
  }
  if (!live) {
    live = await lookup(templateName, "en");
    if (variant === "full") {
      if (matchesLanguage(live, "en") && !paymentThanksBodyHasInvoice(live.definition?.bodyText)) {
        useVariant = undefined;
      }
    } else if (!matchesLanguage(live, "en")) {
      const base = await lookup(getWhatsAppTemplateName("payment_thanks"), "en");
      // The edited base template says "fully settled", so it must never stand in for a partial payment.
      if (matchesLanguage(base, "en") && !paymentThanksBodyHasInvoice(base.definition?.bodyText)) {
        logThanks("partial_template_pending", { tenantId: args.tenantId, paymentId: args.paymentId, wanted: templateName });
        templateName = getWhatsAppTemplateName("payment_thanks");
        useVariant = undefined;
        live = base;
      }
    }
  }
  if (!matchesLanguage(live, templateLanguage)) {
    return fail(`WhatsApp template ${templateName} is not approved yet.`, "skipped");
  }

  const payload = buildPaymentThanksPayload({
    to: toE164,
    templateName,
    amount: args.amount,
    customerName: receivable.partyName,
    invoiceNo: receivable.referenceNo,
    remainingBalance,
    variant: useVariant,
    language: templateLanguage,
  });

  let response: Response;
  const startedAt = Date.now();
  logThanks("template_send_start", {
    tenantId: args.tenantId,
    paymentId: args.paymentId,
    source: account.source,
    templateName,
    to: `***${recipientDigits.slice(-4)}`,
  });
  try {
    response = await fetchImpl(`${WHATSAPP_GRAPH_API_BASE}/${account.phoneNumberId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${account.accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(20_000),
    });
  } catch (error) {
    logThanks("template_send_transport_error", {
      tenantId: args.tenantId,
      paymentId: args.paymentId,
      elapsedMs: Date.now() - startedAt,
      ...errInfo(error),
    });
    const failure = providerTransportFailure(error);
    return fail(failure.ok ? "Network error." : failure.error);
  }
  let body: { messages?: Array<{ id?: string }>; error?: { code?: number } } = {};
  try {
    body = (await response.json()) as typeof body;
  } catch {
    body = {};
  }
  logThanks("template_send_response", {
    tenantId: args.tenantId,
    paymentId: args.paymentId,
    elapsedMs: Date.now() - startedAt,
    httpStatus: response.status,
    code: body.error?.code,
    metaMessage: (body.error as { message?: string } | undefined)?.message?.slice(0, 200),
  });
  if (!response.ok || body.error) return fail(mapWhatsAppErrorCode(body.error?.code ?? response.status));
  const providerMessageId = body.messages?.[0]?.id?.trim();
  if (!providerMessageId) return fail("WhatsApp did not return a message id.");

  await db.whatsAppBillingMessage.update({
    where: { id: messageId },
    data: { status: "sent", providerMessageId, sentAt: new Date().toISOString() },
  });
  await recordBusinessSend({
    source: account.source,
    wabaId: account.wabaId,
    accessToken: account.accessToken,
    tenantId: args.tenantId,
    phoneNumberId: account.phoneNumberId,
    to: payload.to,
    wamid: providerMessageId,
    payload: payload as unknown as Record<string, unknown>,
    text: fillPaymentThanksBody({
      amount: args.amount,
      customerName: receivable.partyName,
      remainingBalance,
      invoiceNo: receivable.referenceNo,
      variant: useVariant,
      language: templateLanguage,
      bodyOverride: live.definition?.bodyText,
    }),
  });
  return { status: "sent" };
}

/** Retry a failed thank-you from Delivery history. Reuses the same row, so no second message per payment. */
export async function retryPaymentThanks(
  tenantId: string,
  messageId: string,
  options: { phoneOverride?: string } = {},
): Promise<PaymentThanksResult> {
  const message = await db.whatsAppBillingMessage.findFirst({ where: { tenantId, id: messageId } });
  if (!message?.receivableId) return { status: "failed", error: "Message was not found." };
  const prefix = "payment-thanks:";
  if (!message.cycleKey.startsWith(prefix)) return { status: "failed", error: "This is not a thank-you message." };
  const paymentId = message.cycleKey.slice(prefix.length);
  const payment = await db.receivablePayment.findFirst({ where: { tenantId, id: paymentId } });
  if (!payment) return { status: "failed", error: "Payment was not found." };
  return sendPaymentThanks({
    tenantId,
    receivableId: message.receivableId,
    paymentId,
    amount: Number(payment.amount),
    triggeredBy: "Retry",
    retry: true,
    phoneOverride: options.phoneOverride,
  });
}
