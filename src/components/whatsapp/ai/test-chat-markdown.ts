import {
  buildSimulatedPayments,
  describeHandoffCode,
  describeSkipReason,
  formatAiLatency,
  type TestChatBehaviorSnapshot,
  type TestChatCustomerContext,
  type TestChatImageMeta,
  type TestChatTurn,
  type TestChatVoiceMeta,
} from "@/lib/whatsapp/ai/test-chat-suggestions";
import type { WhatsAppAiTimingsMs } from "@/lib/whatsapp/ai/telemetry";
import { formatMediaDuration, formatWhatsAppTime } from "./test-chat-media-utils";

export type TestChatMarkdownExportInput = {
  companyName?: string;
  autoOn: boolean;
  setupReady: boolean;
  hasUnsavedDraft: boolean;
  lengthLabel: string;
  toneLabel: string;
  voiceProviderConfigured?: boolean;
  visionProviderConfigured?: boolean;
  behavior: TestChatBehaviorSnapshot;
  customer: TestChatCustomerContext;
  customerLabel?: string;
  turns: readonly TestChatTurn[];
  exportedAt?: Date;
};

function sanitizeSlug(value?: string): string {
  return (value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 28)
    .replace(/-+$/g, "");
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function formatPkr(amount: number): string {
  return `PKR ${amount.toLocaleString("en-PK")}`;
}

function formatPct(value: number): string {
  return `${Math.round(value * 100)}% (${value})`;
}

function formatTimestamp(ms: number): string {
  const iso = Number.isFinite(ms) ? new Date(ms).toISOString() : "—";
  const short = Number.isFinite(ms) ? formatWhatsAppTime(ms) : "—";
  return `${iso} (${short})`;
}

function fenceBlock(value: string, lang = "text"): string {
  let maxRun = 2;
  for (const match of value.matchAll(/`+/g)) {
    if (match[0].length > maxRun) maxRun = match[0].length;
  }
  const fence = "`".repeat(maxRun + 1);
  return `${fence}${lang}\n${value}\n${fence}`;
}

function pushVoiceMeta(lines: string[], voice: TestChatVoiceMeta, heading: string): void {
  lines.push(`**${heading}:**`);
  lines.push(`- Status: \`${voice.status}\``);
  if (voice.provider || voice.model) {
    lines.push(`- Provider / model: \`${voice.provider ?? "unknown"} / ${voice.model ?? "unknown"}\``);
  }
  if (voice.detectedLanguage) {
    lines.push(`- Detected language: \`${voice.detectedLanguage}\``);
  }
  if (voice.preferredReplyLanguage) {
    lines.push(`- Preferred reply language: \`${voice.preferredReplyLanguage}\``);
  }
  if (voice.errorReason) lines.push(`- Error reason: \`${voice.errorReason}\``);
  if (voice.errorDetail) lines.push(`- Error detail: ${voice.errorDetail}`);
  if (voice.transcript?.trim()) {
    lines.push("", "Transcript:", fenceBlock(voice.transcript.trim()));
  }
  if (voice.rawTranscript?.trim() && voice.rawTranscript.trim() !== voice.transcript?.trim()) {
    lines.push("", "Original script transcript:", fenceBlock(voice.rawTranscript.trim()));
  }
  lines.push("");
}

function pushImageMeta(lines: string[], image: TestChatImageMeta, heading: string): void {
  lines.push(`**${heading}:**`);
  lines.push(`- Status: \`${image.status}\``);
  if (image.provider || image.model) {
    lines.push(`- Provider / model: \`${image.provider ?? "unknown"} / ${image.model ?? "unknown"}\``);
  }
  if (image.contentSha256) lines.push(`- Image SHA-256: \`${image.contentSha256}\``);
  if (image.errorReason) lines.push(`- Error reason: \`${image.errorReason}\``);
  if (image.errorDetail) lines.push(`- Error detail: ${image.errorDetail}`);

  const ext = image.extraction;
  if (ext) {
    lines.push("", "Extracted receipt details:");
    lines.push(`- Kind: \`${ext.kind}\``);
    lines.push(`- Transaction status: \`${ext.transactionStatus}\``);
    lines.push(
      `- Amount: ${ext.amount != null ? `${ext.currency ?? "PKR"} ${ext.amount.toLocaleString("en-PK")}` : "Unreadable"}`,
    );
    if (ext.bankOrApp) lines.push(`- Bank / app: ${ext.bankOrApp}`);
    if (ext.transactionRef) lines.push(`- Transaction ref / TID: \`${ext.transactionRef}\``);
    if (ext.transactionDate) lines.push(`- Transaction date: \`${ext.transactionDate}\``);
    if (ext.senderName) lines.push(`- Sender: ${ext.senderName}`);
    if (ext.receiverName || ext.receiverAccountLast4) {
      const acct = ext.receiverAccountLast4 ? ` (···${ext.receiverAccountLast4})` : "";
      lines.push(`- Receiver: ${ext.receiverName ?? "—"}${acct}`);
    }
    if (ext.invoiceRefMentioned) lines.push(`- Mentioned invoice ref: \`${ext.invoiceRefMentioned}\``);
    lines.push(`- Extraction confidence: ${formatPct(ext.confidence)}`);
    if (ext.summary.trim()) {
      lines.push(`- Extraction summary: ${ext.summary.trim()}`);
    }
  }

  const sim = image.paymentSimulation;
  if (sim) {
    lines.push("", "Guardrail & receivable simulation:");
    lines.push(`- Mode: \`${sim.mode}\``);
    lines.push(`- Outcome: \`${sim.outcome}\``);
    lines.push(`- Would record payment in DB: ${sim.wouldRecordPayment ? "Yes" : "No (Sandbox read-only)"}`);
    if (sim.simulatedCustomerName) lines.push(`- Simulated customer: ${sim.simulatedCustomerName}`);
    lines.push(`- Open receivables checked: ${sim.openReceivablesCount}`);
    if (sim.matchedReceivable) {
      lines.push(
        `- Matched receivable: \`${sim.matchedReceivable.invoiceNo}\` (id: \`${sim.matchedReceivable.id}\`, party: ${sim.matchedReceivable.partyName}, outstanding before: ${formatPkr(sim.matchedReceivable.outstanding)})`,
      );
    } else {
      lines.push("- Matched receivable: None");
    }
    if (sim.paymentKind) lines.push(`- Payment kind: \`${sim.paymentKind}\``);
    if (sim.remainingAfter != null) lines.push(`- Remaining after payment: ${formatPkr(sim.remainingAfter)}`);
    lines.push(
      `- Guardrail reasons: ${sim.guardrailReasons.length > 0 ? sim.guardrailReasons.map((r) => `\`${r}\``).join(", ") : "None"}`,
    );
    if (sim.draftReplyText?.trim()) {
      lines.push("", "Draft Inbox reply:", fenceBlock(sim.draftReplyText.trim()));
    }
  }
  lines.push("");
}

function pushTimings(lines: string[], timings: WhatsAppAiTimingsMs): void {
  const stageEntries: Array<[string, number | undefined]> = [
    ["End-to-end", timings.endToEnd],
    ["Preflight", timings.preflight],
    ["Media extraction", timings.mediaExtraction],
    ["Embedding", timings.embedding],
    ["Retrieval", timings.retrieval],
    ["Generation", timings.generation],
    ["Source recheck", timings.sourceRecheck],
    ["Send reservation", timings.sendReservation],
    ["Meta send", timings.metaSend],
    ["Customer response", timings.customerResponse],
  ];
  const presentStages = stageEntries.filter(
    (entry): entry is [string, number] => entry[1] != null && Number.isFinite(entry[1]),
  );

  if (presentStages.length === 0 && !(timings.providerAttempts?.length ?? 0)) {
    return;
  }

  lines.push("**Response Timings:**");
  for (const [label, ms] of presentStages) {
    lines.push(`- ${label}: ${formatAiLatency(ms)} (${Math.round(ms)} ms)`);
  }
  if (timings.providerAttempts && timings.providerAttempts.length > 0) {
    lines.push("- Provider attempts:");
    for (const attempt of timings.providerAttempts) {
      lines.push(
        `  - \`${attempt.provider} / ${attempt.model}\` — \`${attempt.outcome}\` (${formatAiLatency(attempt.durationMs)} / ${Math.round(attempt.durationMs)} ms)`,
      );
    }
  }
  lines.push("");
}

/**
 * Builds a clean filename for an exported AI sandbox test chat Markdown transcript.
 * Example: `test-chat_m-aslam-bhatti_ali-hassan_2026-11-21_1935.md`.
 */
export function buildTestChatMarkdownFileName({
  companyName,
  customerName,
  now = new Date(),
}: {
  companyName?: string;
  customerName?: string;
  now?: Date;
} = {}): string {
  const parts = [sanitizeSlug(companyName), sanitizeSlug(customerName)].filter(Boolean);
  const stamp = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}_${pad2(now.getHours())}${pad2(now.getMinutes())}`;
  const prefix = parts.length > 0 ? `test-chat_${parts.join("_")}` : "test-chat";
  return `${prefix}_${stamp}.md`;
}

/**
 * Serializes the full AI sandbox chat session, simulated customer, active rules,
 * conversation history, and all AI debugging metadata into a structured Markdown document.
 */
export function buildTestChatMarkdown(input: TestChatMarkdownExportInput): string {
  const exportedAt = input.exportedAt ?? new Date();
  const { behavior, customer, turns } = input;

  let customerTurnCount = 0;
  let assistantTurnCount = 0;
  let errorTurnCount = 0;
  for (const turn of turns) {
    if (turn.role === "customer") customerTurnCount++;
    else if (turn.role === "assistant") assistantTurnCount++;
    else errorTurnCount++;
  }

  const lines: string[] = [
    "# WhatsApp AI Test Chat Export",
    "",
    "## Session Context",
    `- **Exported at:** ${formatTimestamp(exportedAt.getTime())}`,
    `- **Company:** ${input.companyName?.trim() || "—"}`,
    `- **WhatsApp automation:** ${input.autoOn ? "Live (Auto-reply enabled)" : "Paused on WhatsApp (Sandbox active)"}`,
    `- **Setup ready:** ${input.setupReady ? "Yes" : "No"}`,
    `- **Unsaved draft rules active:** ${input.hasUnsavedDraft ? "Yes" : "No"}`,
    `- **Voice provider configured:** ${input.voiceProviderConfigured === undefined ? "Unknown" : input.voiceProviderConfigured ? "Yes" : "No"}`,
    `- **Vision provider configured:** ${input.visionProviderConfigured === undefined ? "Unknown" : input.visionProviderConfigured ? "Yes" : "No"}`,
    `- **Turns recorded:** ${turns.length} total (${customerTurnCount} customer, ${assistantTurnCount} assistant, ${errorTurnCount} error)`,
    "",
    "## Simulated Customer",
  ];

  if (customer.mode === "none") {
    lines.push("- **Mode:** `none` (Generic visitor — unlinked WhatsApp number)");
    lines.push(`- **Label:** ${input.customerLabel?.trim() || "Generic visitor"}`);
  } else if (customer.mode === "sample") {
    lines.push("- **Mode:** `sample` (Demo receivable fixture)");
    lines.push(`- **Label:** ${input.customerLabel?.trim() || "Demo Receivable"}`);
    lines.push(`- **Sample invoice:** \`${customer.invoiceNo ?? "INV-TEST-001"}\``);
    lines.push(`- **Sample open amount:** ${formatPkr(customer.amount ?? 50_000)}`);
  } else {
    lines.push("- **Mode:** `real` (Read-only company customer)");
    lines.push(`- **Name:** ${customer.name}`);
    lines.push(`- **Phone:** ${customer.phone || "—"}`);
    lines.push(`- **Party ID:** ${customer.partyId ? `\`${customer.partyId}\`` : "—"}`);
    lines.push(`- **Open invoices:** ${customer.openCount ?? customer.invoices?.length ?? "—"}`);
    lines.push(
      `- **Total outstanding:** ${customer.totalOutstanding != null ? formatPkr(customer.totalOutstanding) : "—"}`,
    );
    if (customer.invoices && customer.invoices.length > 0) {
      lines.push("- **Invoices:**");
      for (const inv of customer.invoices) {
        lines.push(`  - \`${inv.invoiceNo}\` (id: \`${inv.id}\`) — ${formatPkr(inv.outstanding)}`);
      }
    }
  }

  lines.push(
    "",
    "## Active AI Behavior & Rules",
    `- **Tone:** ${input.toneLabel} (\`${behavior.tone}\`)`,
    `- **Default language:** \`${behavior.defaultLanguage}\``,
    `- **Max reply length:** ${input.lengthLabel} (${behavior.maxReplyChars} chars)`,
    `- **Confidence threshold:** ${formatPct(behavior.confidenceThreshold)}`,
    `- **Retrieval coverage threshold:** ${formatPct(behavior.retrievalCoverageThreshold)}`,
    `- **Long thread threshold:** ${behavior.longThreadMessageThreshold} messages`,
    `- **Hide pricing (\`noPricing\`):** ${behavior.noPricing ? "Yes" : "No"}`,
    `- **Blocked topics:** ${behavior.blockedTopics.length > 0 ? behavior.blockedTopics.map((topic) => `\`${topic}\``).join(", ") : "None"}`,
    `- **Voice transcription enabled:** ${behavior.voiceTranscriptionEnabled ? "Yes" : "No"}`,
    `- **Payment receipt mode:** \`${behavior.paymentReceiptMode}\` (auto-record minimum confidence: ${formatPct(behavior.paymentReceiptAutoConfidence)})`,
    `- **Handoff suggestions enabled:** ${behavior.handoffSuggestionsEnabled ? "Yes" : "No"}`,
    `- **Handoff template:** \`${behavior.handoffTemplateName}\` (\`${behavior.handoffTemplateLanguage}\`)`,
    `- **Team alert emails:** ${behavior.notificationEmails.length > 0 ? behavior.notificationEmails.join(", ") : "None"}`,
  );

  if (behavior.instructions.trim()) {
    lines.push("", "### Custom Instructions", fenceBlock(behavior.instructions.trim()));
  }

  const simulatedPayments = buildSimulatedPayments(turns);
  if (simulatedPayments.length > 0) {
    lines.push("", "## Simulated Payments Ledger");
    for (const payment of simulatedPayments) {
      const ref = payment.transactionRef ? ` · ref: \`${payment.transactionRef}\`` : "";
      const hash = payment.contentSha256 ? ` · sha256: \`${payment.contentSha256}\`` : "";
      lines.push(
        `- \`${payment.invoiceNo}\` (receivable \`${payment.receivableId}\`): ${formatPkr(payment.amount)}${ref}${hash}`,
      );
    }
  }

  lines.push("", "## Conversation", "");

  if (turns.length === 0) {
    lines.push("_No messages recorded in this session._", "");
  }

  turns.forEach((turn, index) => {
    const turnNumber = index + 1;
    const timestamp = formatTimestamp(turn.createdAt);

    if (turn.role === "customer") {
      const kind = turn.kind ?? "text";
      lines.push(`### Turn ${turnNumber} — Customer (${kind})`);
      lines.push(`- **Timestamp:** ${timestamp}`);
      if (kind === "voice") {
        if (turn.durationSec != null) {
          lines.push(
            `- **Audio duration:** ${formatMediaDuration(turn.durationSec)} (${turn.durationSec.toFixed(1)} s)`,
          );
        }
        if (turn.fileName) lines.push(`- **File:** \`${turn.fileName}\``);
        if (turn.mimeType) lines.push(`- **MIME type:** \`${turn.mimeType}\``);
        lines.push("");
        if (turn.voiceMeta) {
          pushVoiceMeta(lines, turn.voiceMeta, "Voice Transcription");
        } else if (turn.text.trim()) {
          lines.push("Message:", fenceBlock(turn.text.trim()), "");
        }
      } else if (kind === "image") {
        if (turn.fileName) lines.push(`- **File:** \`${turn.fileName}\``);
        if (turn.mimeType) lines.push(`- **MIME type:** \`${turn.mimeType}\``);
        const caption = (turn.caption ?? turn.text ?? "").trim();
        lines.push("");
        if (caption) {
          lines.push("Caption:", fenceBlock(caption), "");
        }
        if (turn.imageMeta) {
          pushImageMeta(lines, turn.imageMeta, "Client Image Metadata");
        }
      } else {
        lines.push("", "Message:", fenceBlock(turn.text), "");
      }
      return;
    }

    if (turn.role === "error") {
      lines.push(`### Turn ${turnNumber} — Error`);
      lines.push(`- **Timestamp:** ${timestamp}`);
      lines.push(`- **Error:** ${turn.message}`);
      if (turn.retryPayload) {
        lines.push(`- **Retry kind:** \`${turn.retryPayload.kind}\``);
        if (turn.retryPayload.fileName) lines.push(`- **Retry file:** \`${turn.retryPayload.fileName}\``);
        if (turn.retryPayload.mimeType) lines.push(`- **Retry MIME:** \`${turn.retryPayload.mimeType}\``);
        if (turn.retryPayload.durationSec != null) {
          lines.push(`- **Retry duration:** ${formatMediaDuration(turn.retryPayload.durationSec)}`);
        }
      }
      if (turn.customerMessage.trim()) {
        lines.push("", "Customer input:", fenceBlock(turn.customerMessage), "");
      } else {
        lines.push("");
      }
      return;
    }

    const { result } = turn;
    const decision = result.decision;
    const decisionKind = decision.kind;
    const isRule = result.resolvedBy === "rule";
    const confidence = result.confidence ?? decision.confidence;
    const decisionTitle =
      decisionKind === "answer"
        ? "Answer"
        : decisionKind === "handoff"
          ? "Handoff"
          : decisionKind === "skip"
            ? "Skip"
            : decisionKind;

    lines.push(`### Turn ${turnNumber} — Assistant (${decisionTitle})`);
    lines.push(`- **Timestamp:** ${timestamp}`);
    lines.push(`- **Decision:** \`${decisionKind}\``);
    lines.push(`- **Resolved by:** \`${result.resolvedBy ?? "ai"}\` (${isRule ? "Instant rule" : `AI · ${turn.tone}`})`);
    lines.push(`- **Used unsaved draft rules:** ${result.usedDraftBehavior ? "Yes" : "No"}`);
    if (confidence != null && Number.isFinite(confidence)) {
      lines.push(`- **Confidence:** ${formatPct(confidence)}`);
    }
    if (decision.language) {
      lines.push(`- **Decision language:** \`${decision.language}\``);
    }
    if (decisionKind === "handoff") {
      lines.push(
        `- **Handoff code:** \`${decision.code ?? "needs_person"}\` (${describeHandoffCode(decision.code)})`,
      );
      lines.push(`- **Handoff reason:** ${decision.reason ?? "No reason provided"}`);
      lines.push(
        `- **Team email alert would fire:** ${
          behavior.notificationEmails.length > 0
            ? `Yes (${behavior.notificationEmails.join(", ")})`
            : "No (no team alert emails configured)"
        }`,
      );
    } else if (decisionKind === "skip") {
      lines.push(
        `- **Skip reason:** \`${decision.reason ?? "model_skip"}\` (${describeSkipReason(decision.reason)})`,
      );
    } else if (decision.reason) {
      lines.push(`- **Decision reason:** ${decision.reason}`);
    }

    lines.push("");
    if (turn.customerMessage.trim()) {
      lines.push("In response to:", fenceBlock(turn.customerMessage), "");
    }
    if (result.proposedReply != null) {
      lines.push("Proposed reply:", fenceBlock(result.proposedReply), "");
    } else if (decisionKind === "answer") {
      lines.push("Proposed reply: _None_", "");
    }

    if (result.voice) {
      pushVoiceMeta(lines, result.voice, "Response Voice Metadata");
    }
    if (result.image) {
      pushImageMeta(lines, result.image, "Image Extraction & Payment Simulation");
    }
    if (result.timingsMs) {
      pushTimings(lines, result.timingsMs);
    }

    if (result.sources.length > 0) {
      lines.push("**Retrieved Sources:**");
      result.sources.forEach((source, srcIndex) => {
        lines.push(`${srcIndex + 1}. **${source.title}** — relevance ${formatPct(source.score)}`);
        if (source.excerpt.trim()) {
          lines.push("", fenceBlock(source.excerpt.trim()), "");
        }
      });
    } else if (!isRule && !result.image) {
      lines.push("**Retrieved Sources:** None", "");
    }
  });

  // Summary block
  let answeredCount = 0;
  let handoffCount = 0;
  let skippedCount = 0;
  let otherDecisionCount = 0;
  let aiResolvedCount = 0;
  let ruleResolvedCount = 0;
  const endToEndMs: number[] = [];

  for (const turn of turns) {
    if (turn.role !== "assistant") continue;
    const { result } = turn;
    if (result.decision.kind === "answer") answeredCount++;
    else if (result.decision.kind === "handoff") handoffCount++;
    else if (result.decision.kind === "skip") skippedCount++;
    else otherDecisionCount++;

    if (result.resolvedBy === "rule") ruleResolvedCount++;
    else aiResolvedCount++;

    const e2e = result.timingsMs?.endToEnd;
    if (e2e != null && Number.isFinite(e2e)) {
      endToEndMs.push(e2e);
    }
  }

  lines.push("## Summary");
  lines.push(
    `- **Decisions:** ${answeredCount} answered, ${handoffCount} handed off, ${skippedCount} skipped${
      otherDecisionCount > 0 ? `, ${otherDecisionCount} other` : ""
    }, ${errorTurnCount} error${errorTurnCount === 1 ? "" : "s"}`,
  );
  lines.push(`- **Resolution split:** ${aiResolvedCount} AI, ${ruleResolvedCount} instant rule`);
  if (endToEndMs.length > 0) {
    const min = Math.min(...endToEndMs);
    const max = Math.max(...endToEndMs);
    const avg = endToEndMs.reduce((sum, v) => sum + v, 0) / endToEndMs.length;
    lines.push(
      `- **Response latency (${endToEndMs.length} sample${endToEndMs.length === 1 ? "" : "s"}):** min ${formatAiLatency(min)} · avg ${formatAiLatency(avg)} · max ${formatAiLatency(max)}`,
    );
  } else {
    lines.push("- **Response latency:** No timing samples recorded.");
  }
  lines.push("");

  return lines.join("\n");
}

function triggerMarkdownDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * Generates and downloads a complete debugging Markdown transcript of the current sandbox chat.
 */
export function downloadTestChatMarkdown(input: TestChatMarkdownExportInput): string {
  const markdown = buildTestChatMarkdown(input);
  const fileName = buildTestChatMarkdownFileName({
    companyName: input.companyName,
    customerName: input.customerLabel,
    now: input.exportedAt,
  });
  const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
  triggerMarkdownDownload(blob, fileName);
  return fileName;
}
