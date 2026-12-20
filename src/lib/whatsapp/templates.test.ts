import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildDocumentPdfPayload,
  buildFiscalizeReviewDecidedPayload,
  buildFiscalizeReviewRequestedPayload,
  buildInvitePayload,
  buildPasswordChangedPayload,
  buildSignupOtpPayload,
  buildWelcomePayload,
  capDocumentPdfParam,
  getWhatsAppTemplateName,
  sanitizeTemplateText,
  documentPdfTemplatePreviewBody,
  WHATSAPP_DOCUMENT_PDF_BODY,
  WHATSAPP_DOCUMENT_PDF_FOOTER,
} from "./templates";
import {
  mapWhatsAppErrorCode,
  sendInviteWhatsApp,
  sendLoginOtpWhatsApp,
  sendSignupOtpWhatsApp,
} from "./client";

const TO = "+923001234567";

describe("getWhatsAppTemplateName", () => {
  it("uses Amekit Sales and Collect defaults when env is empty", () => {
    expect(getWhatsAppTemplateName("signup_otp", {})).toBe("salesflow_auth");
    expect(getWhatsAppTemplateName("invite", {})).toBe("jadeedx_invite");
    expect(getWhatsAppTemplateName("password_reset_otp", {})).toBe("salesflow_auth");
    expect(getWhatsAppTemplateName("password_changed", {})).toBe("erp_password_changed");
    expect(getWhatsAppTemplateName("welcome", {})).toBe("erp_welcome");
  });

  it("uses env overrides", () => {
    expect(getWhatsAppTemplateName("welcome", { WHATSAPP_TEMPLATE_WELCOME: "custom_welcome" })).toBe(
      "custom_welcome",
    );
  });

  it("defaults document_pdf to erp_document_pdf with WHATSAPP_TEMPLATE_DOCUMENT override", () => {
    expect(getWhatsAppTemplateName("document_pdf", {})).toBe("erp_document_pdf");
    expect(getWhatsAppTemplateName("document_pdf", { WHATSAPP_TEMPLATE_DOCUMENT: "custom_doc" })).toBe(
      "custom_doc",
    );
  });
});

describe("document PDF template", () => {
  it("uses the exact Meta body string", () => {
    expect(WHATSAPP_DOCUMENT_PDF_BODY).toBe(
      "Please see the attached *{{document_label}}* *{{document_number}}* \n\nFrom *{{company_name}}*. \n\nTotal: *{{total_amount}}*. \n\nThank you for your business.",
    );
    expect(WHATSAPP_DOCUMENT_PDF_FOOTER).toBe("Amekit Sales and Collect Document Delivery");
    expect(documentPdfTemplatePreviewBody()).toBe(
      `${WHATSAPP_DOCUMENT_PDF_BODY}\n\n${WHATSAPP_DOCUMENT_PDF_FOOTER}`,
    );
  });

  it("caps document params without the 80-char OTP limit", () => {
    expect(capDocumentPdfParam("  Tax   invoice  ", "label")).toBe("Tax invoice");
    expect(capDocumentPdfParam("a".repeat(100), "label")).toHaveLength(60);
    expect(capDocumentPdfParam("a".repeat(100), "number")).toHaveLength(40);
  });
});

describe("sanitizeTemplateText", () => {
  it("collapses newlines, trims, caps at 80 characters, and uses fallback when empty", () => {
    expect(sanitizeTemplateText("  Acme\n\nLtd  ", "x")).toBe("Acme Ltd");
    expect(sanitizeTemplateText("   ", "your company")).toBe("your company");
    expect(sanitizeTemplateText(null, "there")).toBe("there");
    expect(sanitizeTemplateText("a".repeat(120), "x")).toHaveLength(80);
  });
});

describe("template payloads", () => {
  it("signup OTP matches the salesflow_auth authentication template", () => {
    const payload = buildSignupOtpPayload({
      to: TO,
      code: "123456",
      templateName: "salesflow_auth",
    });
    expect(payload).toEqual({
      messaging_product: "whatsapp",
      to: "923001234567",
      type: "template",
      template: {
        name: "salesflow_auth",
        language: { code: "en" },
        components: [
          { type: "body", parameters: [{ type: "text", text: "123456" }] },
          {
            type: "button",
            sub_type: "url",
            index: "0",
            parameters: [{ type: "text", text: "123456" }],
          },
        ],
      },
    });
  });

  it("invite uses named body params and invite_token button with token only", () => {
    const payload = buildInvitePayload({
      to: TO,
      companyName: "Acme\nTraders",
      role: "admin",
      token: "tok_abc",
      templateName: "jadeedx_invite",
    });
    expect(payload.to).toBe("923001234567");
    expect(payload.template.components).toEqual([
      {
        type: "body",
        parameters: [
          { type: "text", parameter_name: "company_name", text: "Acme Traders" },
          { type: "text", parameter_name: "role", text: "Admin" },
        ],
      },
      {
        type: "button",
        sub_type: "url",
        index: "0",
        parameters: [{ type: "text", parameter_name: "invite_token", text: "tok_abc" }],
      },
    ]);
  });

  it("invite falls back to your company and Team member when values are missing", () => {
    const payload = buildInvitePayload({
      to: TO,
      companyName: "  ",
      token: "t",
      templateName: "jadeedx_invite",
    });
    const body = payload.template.components[0] as { parameters: Array<{ text: string }> };
    expect(body.parameters[0].text).toBe("your company");
    expect(body.parameters[1].text).toBe("Team member");
  });

  it("password changed uses user_name and company_name with no button", () => {
    const payload = buildPasswordChangedPayload({
      to: TO,
      name: "",
      companyName: "Acme",
      templateName: "erp_password_changed",
    });
    expect(payload.template.components).toEqual([
      {
        type: "body",
        parameters: [
          { type: "text", parameter_name: "user_name", text: "there" },
          { type: "text", parameter_name: "company_name", text: "Acme" },
        ],
      },
    ]);
  });

  it("welcome uses user_name, company_name, next_step with fallbacks and no button", () => {
    const active = buildWelcomePayload({
      to: TO,
      name: "",
      companyName: "Acme",
      templateName: "erp_welcome",
    });
    expect(active.template.components).toEqual([
      {
        type: "body",
        parameters: [
          { type: "text", parameter_name: "user_name", text: "there" },
          { type: "text", parameter_name: "company_name", text: "Acme" },
          {
            type: "text",
            parameter_name: "next_step",
            text: "You can sign in to Amekit Sales and Collect now.",
          },
        ],
      },
    ]);

    const pending = buildWelcomePayload({
      to: TO,
      name: "Ali",
      companyName: "Acme",
      pendingApproval: true,
      templateName: "erp_welcome",
    });
    expect(JSON.stringify(pending)).toContain(
      "A Amekit Sales and Collect administrator will activate your account before you can sign in.",
    );
  });

  it("fiscalize review requested carries named params and a URL button keyed on the approval id", () => {
    const payload = buildFiscalizeReviewRequestedPayload({
      to: TO,
      templateName: "erp_fiscalize_review_requested",
      requesterName: "Hammad",
      invoiceNumber: "SI-0024",
      companyName: "Acme Traders",
      approvalId: "apr_123",
    });
    expect(payload.template.components).toEqual([
      {
        type: "body",
        parameters: [
          { type: "text", parameter_name: "requester_name", text: "Hammad" },
          { type: "text", parameter_name: "invoice_number", text: "SI-0024" },
          { type: "text", parameter_name: "company_name", text: "Acme Traders" },
        ],
      },
      {
        type: "button",
        sub_type: "url",
        index: "0",
        parameters: [{ type: "text", text: "apr_123" }],
      },
    ]);
  });

  it("fiscalize review decided pre-formats the decision word and falls back safely", () => {
    const approved = buildFiscalizeReviewDecidedPayload({
      to: TO,
      templateName: "erp_fiscalize_review_decided",
      deciderName: "Ateeq",
      decision: "approve",
      invoiceNumber: "SI-0024",
      decisionNote: "",
      approvalId: "apr_123",
    });
    const body = approved.template.components[0] as { parameters: Array<{ parameter_name: string; text: string }> };
    expect(body.parameters).toEqual([
      { type: "text", parameter_name: "decider_name", text: "Ateeq" },
      { type: "text", parameter_name: "decision_word", text: "approved" },
      { type: "text", parameter_name: "invoice_number", text: "SI-0024" },
      { type: "text", parameter_name: "decision_note", text: "Submit to FBR" },
    ]);

    const rejected = buildFiscalizeReviewDecidedPayload({
      to: TO,
      templateName: "erp_fiscalize_review_decided",
      deciderName: "",
      decision: "reject",
      invoiceNumber: "SI-0024",
      decisionNote: "",
      approvalId: "apr_123",
    });
    const rejectedBody = rejected.template.components[0] as { parameters: Array<{ text: string }> };
    expect(rejectedBody.parameters[0].text).toBe("An admin");
    expect(rejectedBody.parameters[1].text).toBe("did not approve");
    expect(rejectedBody.parameters[3].text).toBe("No Note");

    const rejectedWithNote = buildFiscalizeReviewDecidedPayload({
      to: TO,
      templateName: "erp_fiscalize_review_decided",
      deciderName: "",
      decision: "reject",
      invoiceNumber: "SI-0024",
      decisionNote: "Totals look off",
      approvalId: "apr_123",
    });
    const rejectedWithNoteBody = rejectedWithNote.template.components[0] as { parameters: Array<{ text: string }> };
    expect(rejectedWithNoteBody.parameters[3].text).toBe("Totals look off");
  });
});

describe("mapWhatsAppErrorCode", () => {
  it("maps known Meta codes to short warnings", () => {
    expect(mapWhatsAppErrorCode(131026)).toBe("This number is not reachable on WhatsApp.");
    expect(mapWhatsAppErrorCode(131056)).toBe("WhatsApp rate limit reached. Try again later.");
    expect(mapWhatsAppErrorCode(130429)).toBe("WhatsApp rate limit reached. Try again later.");
    expect(mapWhatsAppErrorCode(131053)).toBe("WhatsApp could not use the PDF attachment.");
    expect(mapWhatsAppErrorCode(132000)).toBe(
      "WhatsApp template parameters do not match the approved template.",
    );
    expect(mapWhatsAppErrorCode(132012)).toBe(
      "WhatsApp template parameters do not match the approved template.",
    );
    expect(mapWhatsAppErrorCode(132018)).toBe(
      "WhatsApp template parameters do not match the approved template.",
    );
    expect(mapWhatsAppErrorCode(132001)).toBe("WhatsApp template is missing or not approved.");
  });

  it("falls back to the generic warning for unknown codes", () => {
    expect(mapWhatsAppErrorCode(999)).toBe("WhatsApp message could not be sent.");
    expect(mapWhatsAppErrorCode(undefined)).toBe("WhatsApp message could not be sent.");
  });
});

describe("client send behavior", () => {
  const SECRET_CODE = "482913";
  const TOKEN = "tok_secret_value";

  beforeEach(() => {
    vi.stubEnv("WHATSAPP_ENABLED", "true");
    vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "meta-access-token");
    vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "1234567890");
    vi.stubEnv("WHATSAPP_LINK_URL_BASE", "https://erp.example.com");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  function jsonResponse(status: number, body: unknown) {
    return new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  }

  it("posts to the Graph messages endpoint with bearer auth and returns the wamid", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const fetchImpl = vi.fn(async () => jsonResponse(200, { messages: [{ id: "wamid.ABC" }] }));

    const notice = await sendSignupOtpWhatsApp("03001234567", SECRET_CODE, fetchImpl as unknown as typeof fetch);

    expect(notice).toEqual({ status: "sent", wamid: "wamid.ABC" });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://graph.facebook.com/v21.0/1234567890/messages");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer meta-access-token");

    const logged = log.mock.calls.map((c) => String(c[0])).join("\n");
    expect(logged).toContain('"event":"whatsapp_send"');
    expect(logged).toContain('"wamid":"wamid.ABC"');
    expect(logged).not.toContain(SECRET_CODE);
  });

  it("sends login OTP with the salesflow_auth authentication payload", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200, { messages: [{ id: "wamid.LOGIN" }] }));
    const notice = await sendLoginOtpWhatsApp("03001234567", SECRET_CODE, fetchImpl as unknown as typeof fetch);
    expect(notice).toEqual({ status: "sent", wamid: "wamid.LOGIN" });
    const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    const body = JSON.parse(String(init.body)) as {
      template: { name: string; components: Array<{ sub_type?: string; parameters?: Array<{ text?: string }> }> };
    };
    expect(body.template.name).toBe("salesflow_auth");
    expect(body.template.components[1]?.sub_type).toBe("url");
    expect(body.template.components[1]?.parameters?.[0]?.text).toBe(SECRET_CODE);
  });

  it("skips when WHATSAPP_ENABLED is not true", async () => {
    vi.stubEnv("WHATSAPP_ENABLED", "false");
    const fetchImpl = vi.fn();
    const notice = await sendSignupOtpWhatsApp("03001234567", SECRET_CODE, fetchImpl as unknown as typeof fetch);
    expect(notice).toEqual({ status: "skipped", reason: "disabled" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("skips when credentials are missing", async () => {
    vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "");
    const fetchImpl = vi.fn();
    const notice = await sendSignupOtpWhatsApp("03001234567", SECRET_CODE, fetchImpl as unknown as typeof fetch);
    expect(notice).toEqual({ status: "skipped", reason: "unconfigured" });
  });

  it("skips blank and invalid phones without calling fetch", async () => {
    const fetchImpl = vi.fn();
    expect(
      await sendSignupOtpWhatsApp("  ", SECRET_CODE, fetchImpl as unknown as typeof fetch),
    ).toEqual({ status: "skipped", reason: "blank" });
    expect(
      await sendSignupOtpWhatsApp("0211111111", SECRET_CODE, fetchImpl as unknown as typeof fetch),
    ).toEqual({ status: "skipped", reason: "invalid_phone" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("skips invite while WHATSAPP_INVITES_ENABLED is not true", async () => {
    vi.stubEnv("WHATSAPP_INVITES_ENABLED", "false");
    vi.stubEnv("WHATSAPP_LINK_URL_BASE", "https://erp.example.com");
    const fetchImpl = vi.fn();
    const notice = await sendInviteWhatsApp(
      { phone: "03001234567", companyName: "Acme", token: "t" },
      fetchImpl as unknown as typeof fetch,
    );
    expect(notice).toEqual({ status: "skipped", reason: "disabled" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("skips invite when the link base is not an https origin", async () => {
    vi.stubEnv("WHATSAPP_INVITES_ENABLED", "true");
    vi.stubEnv("WHATSAPP_LINK_URL_BASE", "https://erp.example.com/");
    const fetchImpl = vi.fn();
    const notice = await sendInviteWhatsApp(
      { phone: "03001234567", companyName: "Acme", token: "t" },
      fetchImpl as unknown as typeof fetch,
    );
    expect(notice).toEqual({ status: "skipped", reason: "no_link_base" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("maps a Meta error to a warning and never throws", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetchImpl = vi.fn(async () =>
      jsonResponse(400, { error: { code: 131026, message: "Recipient not on WhatsApp" } }),
    );
    const notice = await sendSignupOtpWhatsApp("03001234567", SECRET_CODE, fetchImpl as unknown as typeof fetch);
    expect(notice).toEqual({
      status: "failed",
      warning: "This number is not reachable on WhatsApp.",
    });
  });

  it("returns a generic failure when fetch throws", async () => {
    vi.stubEnv("WHATSAPP_INVITES_ENABLED", "true");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetchImpl = vi.fn(async () => {
      throw new Error("network down");
    });
    const notice = await sendInviteWhatsApp(
      { phone: "03001234567", companyName: "Acme", token: TOKEN },
      fetchImpl as unknown as typeof fetch,
    );
    expect(notice).toEqual({ status: "failed", warning: "WhatsApp message could not be sent." });
  });
});
