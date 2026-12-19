import { createHash } from "node:crypto";
import { after } from "next/server";
import { db } from "@/lib/db";
import { requireSessionPermissions, guardPermission } from "@/lib/permissions/session-guard";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { requireTenantId, runUnscoped } from "@/lib/tenant-scope";
import { getSupabaseServiceRole } from "@/lib/supabase/server";
import { resolveCompanyForTenant } from "@/lib/company-context";
import { INVOICE_LOGO_KEY } from "@/lib/app-settings";
import { outstandingOf } from "@/lib/collections/status";
import { loadCompanyWhatsAppConnection, resolveCompanyWhatsAppSendingAccountFromRow } from "@/lib/whatsapp/company-connection";
import { resolveLlmRuntimeProviders } from "@/lib/llm/config/resolve-purchase-import-chain";
import { loadCompanyBankDetails } from "@/lib/company-bank-details-store";
import {
  asksHowToPayOrBankDetails,
  canAnswerWithSavedBankDetails,
  decideAutoReply,
  DEFAULT_AI_BEHAVIOR,
  isBankOrPaymentRequest,
  isModelHandoffForBalanceInquiry,
  isPreModelDeterministicRule,
  kbPaymentDetailsQuery,
  mentionsOpenBalanceContext,
  requestsSpecificOrAlternativePaymentChannel,
  resolveCustomerLanguage,
  shouldLookupCustomerBalance,
  toCustomerBalanceItem,
  type AiBehavior,
  type CustomerAccountBalance,
  type CustomerLanguage,
  type KnowledgeSource,
} from "@/lib/whatsapp/ai/core";
import { embedCompanyKnowledge, generateWhatsAppDecision, providerAttemptsFromError, resolveWhatsAppAiProviders } from "@/lib/whatsapp/ai/providers";
import { transcribeWhatsAppVoice, VOICE_MAX_BYTES } from "@/lib/whatsapp/ai/voice-transcribe";
import { extractPaymentProofFromImage, VISION_MAX_BYTES } from "@/lib/whatsapp/ai/media-vision";
import { findOpenReceivablesForContact } from "@/lib/whatsapp/ai/payment-proof";
import type { PaymentReceiptMode } from "@/lib/whatsapp/ai/payment-proof-rules";
import {
  applySimulatedPaymentsToCandidates,
  buildSampleTestReceivable,
  simulatePaymentProofOutcome,
} from "@/lib/whatsapp/ai/test-chat-media";
import {
  MAX_TEST_CHAT_TURNS,
  type TestChatCustomerContext,
  type TestChatCustomerOption,
  type TestChatImageMeta,
  type TestChatSimulatedPayment,
  type TestChatVoiceMeta,
} from "@/lib/whatsapp/ai/test-chat-suggestions";
import { elapsedMs, summarizeWhatsAppAiLatency, type WhatsAppAiTimingsMs } from "@/lib/whatsapp/ai/telemetry";
import { readWhatsAppAiSettingsSynced, beginKnowledgeReindex, beginKnowledgeUpload, completeKnowledgeUpload, createFaqRevision, createKnowledgeDownload, getKnowledgeReindex, indexKnowledgeRevision, listKnowledgeDocuments, readWhatsAppAiSettings, removeKnowledgeDocument, retryKnowledgeReindex, runKnowledgeReindex, saveWhatsAppAiSettings } from "@/lib/whatsapp/ai/knowledge";
import { WHATSAPP_AI_HANDOFF_BODY } from "@/lib/whatsapp/templates";
import { canChangeCompanyAi } from "@/lib/company-admin-config-access";
import { loadCompanyAdminAiAccess } from "@/lib/company-admin-config-access-store";
import { resolveAvatarStyle } from "@/lib/avatar-styles";
import { meterCpu } from "@/lib/cpu-meter";

const sb = () => getSupabaseServiceRole();
const check = <T,>(result: { data: T; error: { message: string } | null }): T => {
  if (result.error) throw new Error(result.error.message);
  return result.data;
};

async function scope(permission: string) {
  const { user, permissions } = await requireSessionPermissions();
  guardPermission(permission as PermissionKey, permissions);
  const tenantId = await requireTenantId("company AI settings");
  // The superadmin can lock AI for the company (Users → Admin access). Writes are refused then.
  if (permission !== "settings.ai.view") {
    const access = await loadCompanyAdminAiAccess(tenantId);
    if (!canChangeCompanyAi(user.role, access)) {
      throw new Error("You do not have access to this action. AI settings are managed by the platform.");
    }
  }
  return { user, tenantId };
}

function validatedBehavior(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("AI behavior settings are invalid.");
  const raw = value as Record<string, unknown>;
  const tone = raw.tone === "formal" || raw.tone === "professional" || raw.tone === "casual" ? raw.tone : "friendly";
  const defaultLanguage = raw.defaultLanguage === "ur" || raw.defaultLanguage === "ur-ar" ? raw.defaultLanguage : "en";
  const threshold = (field: string, fallback: number) => {
    const candidate = Number(raw[field] ?? fallback);
    return Number.isFinite(candidate) ? Math.max(0, Math.min(1, candidate)) : fallback;
  };
  const maxReplyChars = Math.max(80, Math.min(900, Math.round(Number(raw.maxReplyChars) || 900)));
  const longThreadMessageThreshold = Math.max(3, Math.min(40, Math.round(Number(raw.longThreadMessageThreshold) || 12)));
  const blockedTopics = Array.isArray(raw.blockedTopics) ? raw.blockedTopics.filter((topic): topic is string => typeof topic === "string" && Boolean(topic.trim())).slice(0, 30).map((topic) => topic.trim().slice(0, 80)) : [];
  const notificationEmails = Array.isArray(raw.notificationEmails) ? [...new Set(raw.notificationEmails.filter((email): email is string => typeof email === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)).slice(0, 30).map((email) => email.trim().toLowerCase()))] : [];
  const instructions = typeof raw.instructions === "string" ? raw.instructions.trim().slice(0, 2000) : "";
  const paymentReceiptMode =
    raw.paymentReceiptMode === "off" || raw.paymentReceiptMode === "auto_record"
      ? raw.paymentReceiptMode
      : "assist_confirm";
  const rawAutoConf = Number(raw.paymentReceiptAutoConfidence ?? 0.9);
  const paymentReceiptAutoConfidence = Number.isFinite(rawAutoConf)
    ? Math.max(0.5, Math.min(0.99, rawAutoConf))
    : 0.9;
  return {
    ...DEFAULT_AI_BEHAVIOR,
    tone,
    defaultLanguage,
    confidenceThreshold: threshold("confidenceThreshold", 0.7),
    retrievalCoverageThreshold: threshold("retrievalCoverageThreshold", 0.35),
    maxReplyChars,
    longThreadMessageThreshold,
    noPricing: raw.noPricing === true,
    blockedTopics,
    notificationEmails,
    instructions,
    handoffTemplateName: typeof raw.handoffTemplateName === "string" && raw.handoffTemplateName.trim() ? raw.handoffTemplateName.trim().slice(0, 100) : "erp_ai_handoff",
    handoffTemplateLanguage: typeof raw.handoffTemplateLanguage === "string" ? raw.handoffTemplateLanguage.trim().slice(0, 20) || "en" : "en",
    voiceTranscriptionEnabled: raw.voiceTranscriptionEnabled !== false,
    paymentReceiptMode,
    paymentReceiptAutoConfidence,
    handoffSuggestionsEnabled: raw.handoffSuggestionsEnabled !== false,
  };
}

async function readiness(tenantId: string) {
  const connection = await loadCompanyWhatsAppConnection(tenantId);
  const account = connection ? resolveCompanyWhatsAppSendingAccountFromRow(tenantId, connection) : null;
  const webhook = check(await sb().from("CompanyWhatsAppWebhook").select("verifiedAt,phoneNumberId,wabaId").eq("tenantId", tenantId).maybeSingle()) as { verifiedAt: string | null; phoneNumberId: string; wabaId: string } | null;
  const ownReady = Boolean(connection && connection.accountSource === "own" && account?.status === "ready" && connection.health === "ready");
  const webhookVerified = Boolean(webhook?.verifiedAt && connection && webhook.phoneNumberId === connection.phoneNumberId && webhook.wabaId === connection.wabaId);
  const settings = await readWhatsAppAiSettings(tenantId);
  const [replyProviders, embeddingProviders, visionProviders, fallbackVisionProviders, voiceProviders, activeDocs] = await Promise.all([
    resolveLlmRuntimeProviders(tenantId, "whatsapp_auto_reply"),
    resolveLlmRuntimeProviders(tenantId, "knowledge_embedding"),
    resolveLlmRuntimeProviders(tenantId, "whatsapp_media_vision").catch(() => []),
    resolveLlmRuntimeProviders(tenantId, "purchase_import_vision").catch(() => []),
    resolveLlmRuntimeProviders(tenantId, "whatsapp_voice_transcription").catch(() => []),
    sb().from("CompanyKnowledgeDocument").select("id", { count: "exact", head: true }).eq("tenantId", tenantId).eq("status", "ready"),
  ]);
  const embeddingConfigured = embeddingProviders.some((provider) => provider.provider === settings.embeddingProvider && provider.model === settings.embeddingModel);
  return {
    ownAccountReady: ownReady,
    webhookVerified,
    replyProviderConfigured: replyProviders.length > 0,
    embeddingProfileConfigured: embeddingConfigured,
    visionProviderConfigured: visionProviders.length > 0 || fallbackVisionProviders.length > 0,
    voiceProviderConfigured: voiceProviders.length > 0,
    knowledgeDocuments: activeDocs.count ?? 0,
    canEnable: ownReady && webhookVerified && replyProviders.length > 0 && embeddingConfigured,
    reasons: [
      ...(!ownReady ? ["ownAccount"] : []),
      ...(!webhookVerified ? ["webhook"] : []),
      ...(!replyProviders.length ? ["replyProvider"] : []),
      ...(!embeddingConfigured ? ["embeddingProfile"] : []),
    ],
  };
}

type SyntheticTestInput = {
  kind: "text" | "voice" | "image";
  message: string;
  history: unknown;
  behavior: unknown;
  testCustomer: unknown;
  simulatedPayments: unknown;
  fileBytes?: Buffer;
  fileMime?: string;
};

function parseJsonField(value: FormDataEntryValue | null): unknown {
  if (typeof value !== "string" || !value.trim()) return undefined;
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

function parseSimulatedPayments(value: unknown): TestChatSimulatedPayment[] {
  if (!Array.isArray(value)) return [];
  const items: TestChatSimulatedPayment[] = [];
  for (const raw of value.slice(-MAX_TEST_CHAT_TURNS)) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
    const entry = raw as Record<string, unknown>;
    const amount = Number(entry.amount);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const receivableId =
      typeof entry.receivableId === "string" ? entry.receivableId.trim().slice(0, 120) : "";
    const invoiceNo =
      typeof entry.invoiceNo === "string" ? entry.invoiceNo.trim().slice(0, 80) : "";
    if (!receivableId && !invoiceNo) continue;
    const transactionRef =
      typeof entry.transactionRef === "string" && entry.transactionRef.trim()
        ? entry.transactionRef.trim().slice(0, 120)
        : null;
    const contentSha256 =
      typeof entry.contentSha256 === "string" && entry.contentSha256.trim()
        ? entry.contentSha256.trim().slice(0, 128)
        : null;
    items.push({
      receivableId,
      invoiceNo,
      amount: Math.round(amount * 100) / 100,
      transactionRef,
      contentSha256,
    });
  }
  return items;
}

function parseTestCustomerContext(value: unknown): TestChatCustomerContext {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { mode: "none" };
  const raw = value as Record<string, unknown>;
  if (raw.mode === "sample") {
    const amount = typeof raw.amount === "number" && Number.isFinite(raw.amount) && raw.amount > 0 ? raw.amount : undefined;
    const invoiceNo = typeof raw.invoiceNo === "string" && raw.invoiceNo.trim() ? raw.invoiceNo.trim().slice(0, 60) : undefined;
    return { mode: "sample", ...(amount ? { amount } : {}), ...(invoiceNo ? { invoiceNo } : {}) };
  }
  if (raw.mode === "real") {
    const partyId = typeof raw.partyId === "string" && raw.partyId.trim() ? raw.partyId.trim().slice(0, 100) : null;
    const phone = typeof raw.phone === "string" ? raw.phone.trim().slice(0, 40) : "";
    const name = typeof raw.name === "string" ? raw.name.trim().slice(0, 120) : "";
    if (partyId || phone) {
      return { mode: "real", partyId, phone, name: name || phone || "Customer" };
    }
  }
  return { mode: "none" };
}

async function parseSyntheticTestRequest(request: Request): Promise<SyntheticTestInput> {
  const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";
  if (contentType.includes("multipart/form-data")) {
    const form = await request.formData();
    const rawKind = String(form.get("kind") ?? "text").toLowerCase();
    const kind: "text" | "voice" | "image" =
      rawKind === "voice" || rawKind === "image" ? rawKind : "text";
    const messageEntry = form.get("message") ?? form.get("caption");
    const message = typeof messageEntry === "string" ? messageEntry.trim().slice(0, 2000) : "";
    const fileEntry = form.get("file");
    let fileBytes: Buffer | undefined;
    let fileMime: string | undefined;
    if (fileEntry && typeof fileEntry === "object" && "arrayBuffer" in fileEntry) {
      const blob = fileEntry as Blob;
      fileBytes = Buffer.from(await blob.arrayBuffer());
      fileMime = blob.type || undefined;
    }
    return {
      kind,
      message,
      history: parseJsonField(form.get("history")),
      behavior: parseJsonField(form.get("behavior")),
      testCustomer: parseJsonField(form.get("testCustomer")),
      simulatedPayments: parseJsonField(form.get("simulatedPayments")),
      fileBytes,
      fileMime,
    };
  }
  const body = (await request.json()) as Record<string, unknown>;
  return {
    kind: "text",
    message: typeof body.message === "string" ? body.message.trim().slice(0, 2000) : "",
    history: body.history,
    behavior: body.behavior,
    testCustomer: body.testCustomer,
    simulatedPayments: body.simulatedPayments,
  };
}

async function readCompanyBranding(tenantId: string): Promise<{ name: string; logoUrl: string | null }> {
  const [company, logoSetting] = await Promise.all([
    resolveCompanyForTenant(tenantId).catch(() => null),
    Promise.resolve()
      .then(() =>
        sb().from("AppSetting").select("value").eq("tenantId", tenantId).eq("key", INVOICE_LOGO_KEY).maybeSingle(),
      )
      .then((res) => (res.data as { value?: string } | null)?.value?.trim() || null)
      .catch(() => null),
  ]);
  return {
    name: company?.name?.trim() || "",
    logoUrl: logoSetting,
  };
}

async function listTestCustomers(tenantId: string): Promise<TestChatCustomerOption[]> {
  const rows = await runUnscoped(() =>
    db.receivable.findMany({
      where: { tenantId, deletedAt: null, status: { notIn: ["paid", "written_off"] } },
      orderBy: { updatedAt: "desc" },
      take: 300,
    }),
  );
  const grouped = new Map<string, TestChatCustomerOption>();
  for (const row of rows) {
    const outstanding = outstandingOf({
      amountTotal: Number(row.amountTotal || 0),
      amountPaid: Number(row.amountPaid || 0),
    });
    if (outstanding <= 0.005) continue;
    const phoneDigits = (row.contactPhone ?? "").replace(/\D/g, "");
    const key = row.partyId || (phoneDigits.length >= 7 ? phoneDigits.slice(-10) : row.partyName.trim().toLowerCase());
    if (!key) continue;
    const existing = grouped.get(key);
    const invoiceItem = { id: row.id, invoiceNo: row.referenceNo || row.id.slice(0, 8), outstanding };
    if (existing) {
      existing.openCount += 1;
      existing.totalOutstanding = Math.round((existing.totalOutstanding + outstanding) * 100) / 100;
      if (!existing.contactPhone && row.contactPhone) existing.contactPhone = row.contactPhone;
      if (existing.invoices.length < 5) existing.invoices.push(invoiceItem);
    } else {
      grouped.set(key, {
        key,
        partyId: row.partyId ?? null,
        partyName: row.partyName?.trim() || row.contactPhone || "Customer",
        contactPhone: row.contactPhone?.trim() || "",
        openCount: 1,
        totalOutstanding: Math.round(outstanding * 100) / 100,
        invoices: [invoiceItem],
      });
    }
  }
  return [...grouped.values()]
    .sort((a, b) => b.totalOutstanding - a.totalOutstanding)
    .slice(0, 25);
}

async function checkTestReceiptDuplicates(
  tenantId: string,
  sha256: string,
  transactionRef: string | null,
): Promise<{ dupByHash: boolean; dupByTxRef: boolean }> {
  try {
    const [dupByHash, dupByTxRef] = await Promise.all([
      sha256
        ? sb()
            .from("WhatsAppPaymentReceipt")
            .select("id")
            .eq("tenantId", tenantId)
            .eq("contentSha256", sha256)
            .in("status", ["auto_recorded", "confirmed"])
            .limit(1)
            .maybeSingle()
            .then((r) => Boolean(r.data), () => false)
        : Promise.resolve(false),
      transactionRef?.trim()
        ? sb()
            .from("WhatsAppPaymentReceipt")
            .select("id")
            .eq("tenantId", tenantId)
            .ilike("transactionRef", transactionRef.trim())
            .in("status", ["auto_recorded", "confirmed"])
            .limit(1)
            .maybeSingle()
            .then((r) => Boolean(r.data), () => false)
        : Promise.resolve(false),
    ]);
    return { dupByHash, dupByTxRef };
  } catch {
    return { dupByHash: false, dupByTxRef: false };
  }
}

async function loadSandboxCustomerAccount(
  tenantId: string,
  testCustomer: TestChatCustomerContext,
  simulatedPayments: readonly TestChatSimulatedPayment[],
): Promise<CustomerAccountBalance | undefined> {
  if (testCustomer.mode === "sample") {
    const sample = buildSampleTestReceivable({ amount: testCustomer.amount, invoiceNo: testCustomer.invoiceNo });
    const adjusted = applySimulatedPaymentsToCandidates([sample], simulatedPayments);
    return {
      knownCustomer: true,
      customerName: sample.partyName,
      openInvoices: adjusted.map(toCustomerBalanceItem),
    };
  }
  if (testCustomer.mode === "real") {
    try {
      const rawCandidates = await findOpenReceivablesForContact(tenantId, testCustomer.phone, testCustomer.partyId);
      const candidates = applySimulatedPaymentsToCandidates(rawCandidates, simulatedPayments);
      return {
        knownCustomer: true,
        customerName: rawCandidates[0]?.partyName?.trim() || testCustomer.name,
        openInvoices: candidates.map(toCustomerBalanceItem),
      };
    } catch (error) {
      console.warn("[company-ai] test customer balance lookup failed", error);
      return undefined;
    }
  }
  return undefined;
}

async function syntheticTest(tenantId: string, input: SyntheticTestInput) {
  const startedAt = performance.now();
  if (input.kind === "text" && !input.message) {
    throw new Error("Enter a sample customer message.");
  }
  if (input.kind === "voice") {
    if (!input.fileBytes || input.fileBytes.length === 0) {
      throw new Error("Record or select a voice message.");
    }
    if (input.fileBytes.length > VOICE_MAX_BYTES) {
      throw new Error("Voice note is too large (max 5 MB).");
    }
  }
  if (input.kind === "image") {
    if (!input.fileBytes || input.fileBytes.length === 0) {
      throw new Error("Select an image to test.");
    }
    if (input.fileBytes.length > VISION_MAX_BYTES) {
      throw new Error("Image is too large (max 5 MB).");
    }
  }

  const history = Array.isArray(input.history)
    ? input.history
        .filter((entry): entry is { direction: "inbound" | "outbound"; text: string } =>
          !!entry &&
          typeof entry === "object" &&
          ((entry as { direction?: unknown }).direction === "inbound" || (entry as { direction?: unknown }).direction === "outbound") &&
          typeof (entry as { text?: unknown }).text === "string",
        )
        .slice(-12)
        .map((entry) => ({ direction: entry.direction, text: entry.text.trim().slice(0, 2000) }))
        .filter((entry) => Boolean(entry.text))
    : [];

  const hasBehaviorOverride = Boolean(input.behavior && typeof input.behavior === "object" && !Array.isArray(input.behavior));
  const settings = await readWhatsAppAiSettings(tenantId);
  const effectiveBehaviorRaw = hasBehaviorOverride
    ? validatedBehavior(input.behavior)
    : settings.behavior;
  const behavior = effectiveBehaviorRaw as Partial<AiBehavior>;
  const testCustomer = parseTestCustomerContext(input.testCustomer);
  const simulatedPayments = parseSimulatedPayments(input.simulatedPayments);

  const timingsMs: WhatsAppAiTimingsMs = { preflight: elapsedMs(startedAt), providerAttempts: [] };
  let message = input.message;
  let forcedReplyLanguage: CustomerLanguage | null = null;
  let voiceMeta: TestChatVoiceMeta | undefined;
  let imageMeta: TestChatImageMeta | undefined;

  if (input.kind === "voice" && input.fileBytes) {
    if (behavior.voiceTranscriptionEnabled === false) {
      message = "";
      voiceMeta = { status: "disabled" };
    } else {
      const mediaStartedAt = performance.now();
      const stt = await transcribeWhatsAppVoice({
        tenantId,
        bytes: input.fileBytes,
        mime: input.fileMime || "audio/ogg",
      });
      timingsMs.mediaExtraction = elapsedMs(mediaStartedAt);
      timingsMs.providerAttempts!.push(...stt.providerAttempts);
      if (stt.ok) {
        message = stt.transcript;
        forcedReplyLanguage = stt.preferredReplyLanguage;
        voiceMeta = {
          status: "transcribed",
          transcript: stt.transcript,
          ...(stt.rawTranscript ? { rawTranscript: stt.rawTranscript } : {}),
          detectedLanguage: stt.detectedLanguage,
          preferredReplyLanguage: stt.preferredReplyLanguage,
          provider: stt.provider,
          model: stt.model,
        };
      } else {
        message = "";
        voiceMeta = {
          status: "failed",
          errorReason: stt.reason,
          ...(stt.error ? { errorDetail: stt.error } : {}),
        };
      }
    }
  } else if (input.kind === "image" && input.fileBytes) {
    const receiptMode: PaymentReceiptMode =
      behavior.paymentReceiptMode === "auto_record" || behavior.paymentReceiptMode === "off"
        ? behavior.paymentReceiptMode
        : "assist_confirm";
    const autoConfidence = Number.isFinite(Number(behavior.paymentReceiptAutoConfidence))
      ? Math.max(0.5, Math.min(0.99, Number(behavior.paymentReceiptAutoConfidence)))
      : 0.9;

    if (receiptMode === "off") {
      imageMeta = { status: "disabled" };
    } else {
      const mediaStartedAt = performance.now();
      const vision = await extractPaymentProofFromImage({
        tenantId,
        bytes: input.fileBytes,
        mime: input.fileMime || "image/jpeg",
        caption: input.message || undefined,
      });
      timingsMs.mediaExtraction = elapsedMs(mediaStartedAt);
      timingsMs.providerAttempts!.push(...vision.providerAttempts);

      if (!vision.ok) {
        imageMeta = {
          status: "failed",
          errorReason: vision.reason,
          ...(vision.error ? { errorDetail: vision.error } : {}),
        };
      } else if (vision.data.kind === "payment_receipt") {
        const sha256 = createHash("sha256").update(input.fileBytes).digest("hex");
        const [{ dupByHash, dupByTxRef }, rawCandidates, branding] = await Promise.all([
          checkTestReceiptDuplicates(tenantId, sha256, vision.data.transactionRef),
          testCustomer.mode === "real"
            ? findOpenReceivablesForContact(tenantId, testCustomer.phone, testCustomer.partyId).catch(() => [])
            : testCustomer.mode === "sample"
              ? Promise.resolve([buildSampleTestReceivable({ amount: testCustomer.amount, invoiceNo: testCustomer.invoiceNo })])
              : Promise.resolve([]),
          readCompanyBranding(tenantId),
        ]);
        const candidates = applySimulatedPaymentsToCandidates(rawCandidates, simulatedPayments);
        const sessionDupByHash = Boolean(
          sha256 && simulatedPayments.some((p) => p.contentSha256 && p.contentSha256 === sha256),
        );
        const txRefNorm = (vision.data.transactionRef ?? "").trim().toLowerCase();
        const sessionDupByTxRef = Boolean(
          txRefNorm &&
            simulatedPayments.some(
              (p) => (p.transactionRef ?? "").trim().toLowerCase() === txRefNorm,
            ),
        );

        const defaultLang =
          behavior.defaultLanguage === "ur" || behavior.defaultLanguage === "ur-ar"
            ? behavior.defaultLanguage
            : "en";
        const replyLang = resolveCustomerLanguage(input.message, history, defaultLang);
        const sim = simulatePaymentProofOutcome({
          extraction: vision.data,
          caption: input.message || undefined,
          candidates,
          duplicateImage: dupByHash || sessionDupByHash,
          duplicateTransactionRef: dupByTxRef || sessionDupByTxRef,
          mode: receiptMode,
          confidenceThreshold: autoConfidence,
          companyName: branding.name || "our company",
          customerName:
            testCustomer.mode === "real"
              ? testCustomer.name
              : testCustomer.mode === "sample"
                ? "Sample Customer"
                : null,
          language: replyLang,
        });

        timingsMs.endToEnd = elapsedMs(startedAt);
        return {
          decision: sim.decision,
          proposedReply: sim.decision.kind === "answer" ? sim.decision.answer : null,
          sources: [] as KnowledgeSource[],
          confidence: sim.decision.kind === "skip" ? null : sim.decision.confidence,
          timingsMs,
          resolvedBy: "ai" as const,
          usedDraftBehavior: hasBehaviorOverride,
          image: {
            status: "extracted" as const,
            provider: vision.provider,
            model: vision.model,
            contentSha256: sha256,
            extraction: vision.data,
            paymentSimulation: sim.paymentSimulation,
          },
        };
      } else {
        imageMeta = {
          status: "extracted",
          provider: vision.provider,
          model: vision.model,
          extraction: vision.data,
        };
        if (input.message.trim() && vision.data.summary) {
          message = `${input.message.trim()}\n[Image: ${vision.data.summary}]`;
        }
      }
    }
  }

  const isBalanceInquiry = shouldLookupCustomerBalance({
    customerMessage: message,
    history,
    behavior,
    inboundType: input.kind,
  });
  const balanceWantsPaymentDetails = isBalanceInquiry && asksHowToPayOrBankDetails(message);
  const settledByPreModelRule = !isBalanceInquiry && isPreModelDeterministicRule({ customerMessage: message, history, behavior });
  const shouldLoadBankDetails = balanceWantsPaymentDetails || (!isBalanceInquiry && !settledByPreModelRule && isBankOrPaymentRequest(message));
  const shouldLoadAccountUpfront =
    isBalanceInquiry || (!settledByPreModelRule && isBankOrPaymentRequest(message) && mentionsOpenBalanceContext(message));

  let [bankDetails, customerAccount] = await Promise.all([
    shouldLoadBankDetails ? loadCompanyBankDetails(tenantId).catch(() => "") : Promise.resolve(""),
    shouldLoadAccountUpfront ? loadSandboxCustomerAccount(tenantId, testCustomer, simulatedPayments) : Promise.resolve(undefined),
  ]);

  const canUseSavedBank =
    Boolean(bankDetails.trim()) && !requestsSpecificOrAlternativePaymentChannel(message, bankDetails);
  const balanceNeedsKbPaymentDetails = Boolean(
    balanceWantsPaymentDetails && customerAccount?.knownCustomer && !canUseSavedBank,
  );
  const directBankReply =
    !isBalanceInquiry && !settledByPreModelRule && canAnswerWithSavedBankDetails(message, bankDetails);
  const needsModel = isBalanceInquiry ? balanceNeedsKbPaymentDetails : (!settledByPreModelRule && !directBankReply);

  if (timingsMs.mediaExtraction == null) {
    timingsMs.preflight = elapsedMs(startedAt);
  }
  const hits: Array<{ title: string; text: string; score: number; source: KnowledgeSource }> = [];
  let generated: Awaited<ReturnType<typeof generateWhatsAppDecision>> | null = null;
  let providerFailed = false;
  let modelIdentifiedInquiryKind: "balance" | "due_date" | null = null;
  let modelWantsPaymentDetails = false;
  let modelBalanceLanguage: CustomerLanguage | null = null;

  if (needsModel) {
    const providerProfilesResult = await resolveWhatsAppAiProviders(tenantId)
      .then((profiles) => ({ profiles, error: null as unknown }))
      .catch((error: unknown) => ({ profiles: null, error }));
    if (timingsMs.mediaExtraction == null) {
      timingsMs.preflight = elapsedMs(startedAt);
    }
    providerFailed = Boolean(providerProfilesResult.error);
    const runKbDecision = async (
      queryMessage: string,
      queryHistory: Array<{ direction: "inbound" | "outbound"; text: string }>,
    ) => {
      const targetHits: Array<{ title: string; text: string; score: number; source: KnowledgeSource }> = [];
      const embeddingStartedAt = performance.now();
      let query: number[];
      try {
        [query] = await embedCompanyKnowledge(
          tenantId,
          { provider: settings.embeddingProvider, model: settings.embeddingModel },
          [queryMessage],
          "RETRIEVAL_QUERY",
          providerProfilesResult.profiles?.embedding,
        );
      } finally {
        timingsMs.embedding = (timingsMs.embedding ?? 0) + elapsedMs(embeddingStartedAt);
      }
      const retrievalStartedAt = performance.now();
      try {
        const rawHits = check(await sb().rpc("match_company_knowledge", { p_tenant: tenantId, p_embedding: query, p_take: 6 })) as Array<Record<string, unknown>>;
        for (const hit of rawHits) {
          const score = Number(hit.score);
          if (typeof hit.documentId !== "string" || typeof hit.revisionId !== "string" || typeof hit.chunkId !== "string" || typeof hit.title !== "string" || typeof hit.content !== "string" || !Number.isFinite(score) || score < Number(behavior.retrievalCoverageThreshold ?? 0.35)) continue;
          targetHits.push({ title: hit.title, text: hit.content, score, source: { documentId: hit.documentId, revisionId: hit.revisionId, chunkId: hit.chunkId, title: hit.title, excerpt: hit.content.slice(0, 300), score } });
        }
        targetHits.splice(6);
      } finally {
        timingsMs.retrieval = (timingsMs.retrieval ?? 0) + elapsedMs(retrievalStartedAt);
      }
      const generationStartedAt = performance.now();
      try {
        const decision = await generateWhatsAppDecision(tenantId, {
          behavior: effectiveBehaviorRaw,
          message: queryMessage,
          history: queryHistory,
          sources: targetHits.map((hit) => ({ title: hit.title, text: hit.text, score: hit.score, chunkId: hit.source.chunkId })),
          providers: providerProfilesResult.profiles?.reply,
          ...(forcedReplyLanguage ? { preferredLanguage: forcedReplyLanguage } : {}),
        });
        timingsMs.providerAttempts!.push(...decision.providerAttempts);
        return { decision, hits: targetHits };
      } catch (error) {
        timingsMs.providerAttempts!.push(...providerAttemptsFromError(error));
        throw error;
      } finally {
        timingsMs.generation = (timingsMs.generation ?? 0) + elapsedMs(generationStartedAt);
      }
    };

    try {
      if (providerProfilesResult.error) throw providerProfilesResult.error;
      const defaultLang = behavior.defaultLanguage === "ur" || behavior.defaultLanguage === "ur-ar" ? behavior.defaultLanguage : "en";
      const resolvedLang = forcedReplyLanguage ?? resolveCustomerLanguage(message, history, defaultLang);
      const queryMessage = balanceNeedsKbPaymentDetails ? kbPaymentDetailsQuery(resolvedLang, message) : message;
      const queryHistory = balanceNeedsKbPaymentDetails ? [] : history;
      const initial = await runKbDecision(queryMessage, queryHistory);
      hits.push(...initial.hits);
      generated = initial.decision;

      const coercedBalanceInquiry =
        generated.action === "handoff" && isModelHandoffForBalanceInquiry(generated.reason, message);
      if (
        (generated.action === "balance_inquiry" ||
          generated.action === "due_date_inquiry" ||
          coercedBalanceInquiry) &&
        !balanceNeedsKbPaymentDetails
      ) {
        modelIdentifiedInquiryKind = generated.action === "due_date_inquiry" ? "due_date" : "balance";
        modelWantsPaymentDetails = Boolean(generated.wantsPaymentDetails) || asksHowToPayOrBankDetails(message);
        modelBalanceLanguage = generated.language ?? null;
        if (!customerAccount) {
          customerAccount = await loadSandboxCustomerAccount(tenantId, testCustomer, simulatedPayments);
        }
        if (modelWantsPaymentDetails && !bankDetails.trim()) {
          bankDetails = await loadCompanyBankDetails(tenantId).catch(() => "");
        }
        const modelCanUseSavedBank =
          Boolean(bankDetails.trim()) && !requestsSpecificOrAlternativePaymentChannel(message, bankDetails);
        if (modelWantsPaymentDetails && customerAccount?.knownCustomer && !modelCanUseSavedBank) {
          const kbLang = forcedReplyLanguage ?? modelBalanceLanguage ?? resolvedLang;
          try {
            const kbResult = await runKbDecision(kbPaymentDetailsQuery(kbLang, message), []);
            hits.length = 0;
            hits.push(...kbResult.hits);
            generated = kbResult.decision;
          } catch {
            providerFailed = true;
          }
        }
      }
    } catch { providerFailed = true; }
  }

  const effectiveBankDetails =
    bankDetails.trim() && !requestsSpecificOrAlternativePaymentChannel(message, bankDetails)
      ? bankDetails
      : "";
  const decision = decideAutoReply({
    customerMessage: message,
    bankDetails: (directBankReply || balanceWantsPaymentDetails || modelWantsPaymentDetails) ? effectiveBankDetails : undefined,
    customerAccount,
    history,
    hits: hits.map((hit) => ({ text: hit.text, score: hit.score, source: hit.source })),
    confidence: generated?.confidence ?? null,
    answer: generated?.answer ?? null,
    language: isBalanceInquiry
      ? (forcedReplyLanguage ?? null)
      : (forcedReplyLanguage ?? modelBalanceLanguage ?? generated?.language ?? null),
    modelWantsHandoff: !modelIdentifiedInquiryKind && generated?.action === "handoff",
    modelWantsSkip: !modelIdentifiedInquiryKind && generated?.action === "skip",
    modelWantsAck: !modelIdentifiedInquiryKind && generated?.action === "ack",
    modelWantsClarify: generated?.action === "clarify",
    modelWantsBalanceInquiry: modelIdentifiedInquiryKind === "balance",
    modelWantsDueDateInquiry: modelIdentifiedInquiryKind === "due_date",
    modelWantsPaymentDetails,
    modelHandoffReason: generated?.reason,
    providerFailed,
    unsupported: !message.trim() || /^unsupported message/i.test(message),
    inboundType: input.kind,
    windowOpen: true,
    paused: false,
    enabled: true,
    behavior,
  });
  timingsMs.endToEnd = elapsedMs(startedAt);
  return {
    decision,
    proposedReply: decision.kind === "answer" ? decision.answer : null,
    sources: decision.kind === "skip" ? [] : decision.sources,
    confidence: decision.kind === "skip" ? null : decision.confidence,
    timingsMs,
    resolvedBy: needsModel ? ("ai" as const) : ("rule" as const),
    usedDraftBehavior: hasBehaviorOverride,
    ...(voiceMeta ? { voice: voiceMeta } : {}),
    ...(imageMeta ? { image: imageMeta } : {}),
  };
}

type ScopeResolver = (permission: string) => Promise<{
  user: { id: string; name?: string; avatarStyle?: string };
  tenantId: string;
}>;

export async function handleCompanyAi(request: Request, context: { params: Promise<{ path: string[] }> }, resolveScope: ScopeResolver = scope) {
  const path = (await context.params).path;
  const url = new URL(request.url);
  const write = request.method === "POST";
  if (write && request.headers.get("origin") && request.headers.get("origin") !== url.origin) return Response.json({ error: "Forbidden" }, { status: 403 });
  try {
    if (path[0] === "settings") {
      const { user, tenantId } = await resolveScope(write ? "settings.ai.manage" : "settings.ai.view");
      if (!write) {
        const [settingsData, readinessData, company] = await Promise.all([
          readWhatsAppAiSettingsSynced(tenantId),
          readiness(tenantId),
          readCompanyBranding(tenantId),
        ]);
        const viewer = {
          id: user.id,
          name: user.name ?? "",
          avatarStyle: resolveAvatarStyle(user.avatarStyle),
        };
        return Response.json({ settings: settingsData, readiness: readinessData, company, viewer, handoffTemplatePreview: WHATSAPP_AI_HANDOFF_BODY });
      }
      const body = await request.json() as Record<string, unknown>;
      const behavior = validatedBehavior(body.behavior);
      const enabled = body.autoReplyEnabled === true;
      if (enabled && !(await readiness(tenantId)).canEnable) throw new Error("Complete all AI reply readiness checks before enabling automation.");
      const saved = await saveWhatsAppAiSettings(tenantId, user.id, { autoReplyEnabled: enabled, behavior, embeddingProvider: typeof body.embeddingProvider === "string" ? body.embeddingProvider : undefined, embeddingModel: typeof body.embeddingModel === "string" ? body.embeddingModel : undefined });
      return Response.json({ settings: saved, readiness: await readiness(tenantId) });
    }
    if (path[0] === "latency" && request.method === "GET") {
      const { tenantId } = await resolveScope("settings.ai.view");
      const runs = check(await sb().from("WhatsAppAiRun").select("status,timingsMs")
        .eq("tenantId", tenantId).in("status", ["answered", "handed_off"])
        .not("timingsMs", "is", null).order("createdAt", { ascending: false }).limit(100)) as Array<{ status: string; timingsMs: unknown }>;
      return Response.json({ sampleLimit: 100, ...summarizeWhatsAppAiLatency(runs) });
    }
    if (path[0] === "knowledge" && request.method === "GET" && path[1] === "members") {
      const { tenantId } = await resolveScope("settings.ai.view");
      const members = await dbMembers(tenantId);
      return Response.json(members);
    }
    if (path[0] === "knowledge" && request.method === "GET" && path[1] === "test-customers") {
      const { tenantId } = await resolveScope("settings.ai.view");
      return Response.json(await listTestCustomers(tenantId));
    }
    if (path[0] === "knowledge" && path[1] === "reindex" && request.method === "GET") {
      const { tenantId } = await resolveScope("settings.ai.view");
      return Response.json(await getKnowledgeReindex(tenantId));
    }
    if (path[0] === "knowledge" && request.method === "GET" && path.length === 1) {
      const { tenantId } = await resolveScope("settings.ai.view");
      return Response.json(await listKnowledgeDocuments(tenantId));
    }
    if (path[0] === "knowledge" && path[1] && path[2] === "download" && request.method === "GET") {
      const { tenantId } = await resolveScope("settings.ai.view");
      return Response.redirect(await createKnowledgeDownload(tenantId, path[1]));
    }
    if (path[0] === "knowledge" && path[1] === "test" && write) {
      const { tenantId } = await resolveScope("settings.ai.view");
      return Response.json(await syntheticTest(tenantId, await parseSyntheticTestRequest(request)));
    }
    if (path[0] === "knowledge" && write) {
      const { user, tenantId } = await resolveScope("settings.ai.knowledge");
      const body = await request.json() as Record<string, unknown>;
      if (path[1] === "reindex" && request.method === "POST") {
        const action = body.action === "retry" ? "retry" : "begin";
        const result = action === "begin"
          ? await beginKnowledgeReindex(tenantId, user.id, { provider: String(body.provider ?? ""), model: String(body.model ?? "") })
          : null;
        const candidateJobId = action === "begin" ? result?.jobId : String(body.jobId ?? "");
        const jobId = typeof candidateJobId === "string" && candidateJobId ? candidateJobId : null;
        if (action === "retry" && (!jobId || !/^[0-9a-f-]{36}$/i.test(jobId))) throw new Error("Knowledge reindex not found.");
        if (jobId) after(() => meterCpu("after:knowledge-index", async () => {
          try { await (action === "begin" ? runKnowledgeReindex(tenantId, jobId) : retryKnowledgeReindex(tenantId, jobId)); }
          catch (error) {
            const message = error instanceof Error ? error.message : "Knowledge reindex failed.";
            await sb().from("CompanyKnowledgeReindex").update({ status: "failed", error: message.slice(0, 500), updatedAt: new Date().toISOString() }).eq("tenantId", tenantId).eq("id", jobId);
            console.error("[company-ai] knowledge reindex failed", error);
          }
        }));
        return Response.json({ ...result, status: jobId ? "processing" : result?.noDocuments ? "ready" : "unchanged" });
      }
      if (path[1] === "upload") {
        if (path[2] === "begin") return Response.json(await beginKnowledgeUpload(tenantId, user.id, { title: String(body.title ?? ""), filename: String(body.filename ?? ""), mimeType: String(body.mimeType ?? ""), size: Number(body.size), documentId: typeof body.documentId === "string" ? body.documentId : undefined }));
        if (path[2] === "complete" || path[2] === "retry") {
          const documentId = String(body.documentId ?? "");
          const revisionId = String(body.revisionId ?? "");
          if (!/^[0-9a-f-]{36}$/i.test(documentId) || !/^[0-9a-f-]{36}$/i.test(revisionId)) throw new Error("Knowledge revision not found.");
          // Both complete and retry must confirm the file is really in storage first. Retry can run after
          // a browser upload that never finished; without this check indexing fails later with "Object not found".
          const completion = await completeKnowledgeUpload(tenantId, documentId, revisionId);
          after(() => meterCpu("after:knowledge-index", async () => { try { await indexKnowledgeRevision(tenantId, documentId, revisionId, { createdDocument: completion.createdDocument, deadlineAt: Date.now() + 140_000 }); } catch (error) { console.error("[company-ai] knowledge indexing failed", error); } }));
          return Response.json({ ok: true, status: "processing" });
        }
      }
      if (path[1] === "faq") {
        const result = await createFaqRevision(tenantId, user.id, { id: typeof body.id === "string" ? body.id : undefined, question: String(body.question ?? ""), answer: String(body.answer ?? "") }, { deferIndex: true });
        if (!result.documentId || !result.revisionId) throw new Error("FAQ indexing could not be started.");
        const documentId = result.documentId;
        const revisionId = result.revisionId;
        after(() => meterCpu("after:knowledge-index", async () => { try { await indexKnowledgeRevision(tenantId, documentId, revisionId, { createdDocument: !body.id, deadlineAt: Date.now() + 140_000 }); } catch (error) { console.error("[company-ai] FAQ indexing failed", error); } }));
        return Response.json({ ...result, status: "processing" });
      }
      if (path[1] === "remove" && typeof body.documentId === "string") return Response.json(await removeKnowledgeDocument(tenantId, body.documentId));
      return Response.json({ error: "Not found" }, { status: 404 });
    }
    return Response.json({ error: "Not found" }, { status: 404 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Request failed.";
    const status = message === "Unauthorized" ? 401 : message === "Forbidden" || message.includes("access to this action") ? 403 : 400;
    return Response.json({ error: message.slice(0, 300) }, { status });
  }
}

async function dbMembers(tenantId: string) {
  return db.appUser.findMany({ where: { tenantId, active: true }, select: "id,name,email,role", orderBy: { name: "asc" }, take: 100 });
}
