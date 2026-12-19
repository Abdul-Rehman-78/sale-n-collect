"use client";

import {
  memo,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import {
  ArrowLeft,
  Camera,
  CheckCheck,
  ChevronDown,
  CircleAlert,
  Download,
  FileAudio,
  FileText,
  ImageDown,
  ImagePlus,
  Loader2,
  Mic,
  MoreVertical,
  Paperclip,
  RotateCcw,
  SendHorizontal,
  ShieldAlert,
  Smile,
  Sparkles,
  Square,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { DicebearAvatar } from "@/components/dicebear-avatar";
import { useI18n } from "@/components/language-provider";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { resolveAvatarStyle, type AvatarStyleId } from "@/lib/avatar-styles";
import { WHATSAPP_ICON_PATH } from "@/lib/collections/branding-contact";
import { cn } from "@/lib/utils";
import { reactNodesFromWhatsAppBody } from "@/lib/whatsapp/format-body";
import {
  behaviorFingerprint,
  buildSimulatedPayments,
  buildSyntheticHistory,
  describeHandoffCode,
  describeSkipReason,
  formatAiLatency,
  MAX_TEST_CHAT_TURNS,
  type TestChatApiResponse,
  type TestChatBehaviorSnapshot,
  type TestChatCustomerContext,
  type TestChatRetryPayload,
  type TestChatSuggestion,
  type TestChatTurn,
} from "@/lib/whatsapp/ai/test-chat-suggestions";
import {
  extensionForMime,
  extractAudioWaveform,
  formatWhatsAppTime,
  prepareTestImageFile,
  validateTestAudioFile,
} from "./test-chat-media-utils";
import { captureTestChatLongScreenshot } from "./test-chat-screenshot";
import { downloadTestChatMarkdown } from "./test-chat-markdown";
import {
  customerAvatarSeed,
  WhatsAppCustomerSimulatorCard,
} from "./whatsapp-customer-simulator";
import { WhatsAppEmojiPicker } from "./whatsapp-emoji-picker";
import { WhatsAppImageBubble } from "./whatsapp-image-bubble";
import { WhatsAppPaymentResultCard } from "./whatsapp-payment-result-card";
import { WhatsAppVoiceBubble } from "./whatsapp-voice-bubble";
import {
  useWhatsAppVoiceRecorder,
  WhatsAppVoiceRecorderDrawer,
} from "./whatsapp-voice-recorder";
import "./whatsapp-chat.css";

function isLargeEmojiOnly(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || /[\p{L}\p{N}]/u.test(trimmed)) return false;
  if (!/\p{Extended_Pictographic}/u.test(trimmed)) return false;
  const compact = trimmed.replace(/\s+/g, "");
  const count =
    typeof Intl !== "undefined" && "Segmenter" in Intl
      ? [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(compact)].length
      : [...compact].length;
  return count >= 1 && count <= 3;
}

function dropLastExchange(turns: TestChatTurn[]): TestChatTurn[] {
  if (!turns.length) return turns;
  const last = turns[turns.length - 1]!;
  if (last.role === "assistant" || last.role === "error") {
    const prev = turns[turns.length - 2];
    return prev?.role === "customer" ? turns.slice(0, -2) : turns.slice(0, -1);
  }
  return turns.slice(0, -1);
}

/**
 * Isolated multi-turn sandbox chat hook backed by `POST {apiBase}/knowledge/test`.
 * Supports text, live/uploaded voice notes, and payment receipt images.
 * Never auto-fires on mount or setting changes; requests run strictly on explicit user actions.
 */
export function useAiTestChat(input: {
  apiBase: string;
  behavior: TestChatBehaviorSnapshot;
  hasUnsavedDraft: boolean;
}) {
  const { apiBase, behavior, hasUnsavedDraft } = input;
  const [turns, setTurns] = useState<TestChatTurn[]>([]);
  const [sending, setSending] = useState(false);
  const [sendingKind, setSendingKind] = useState<"text" | "voice" | "image" | null>(null);
  const [testCustomer, setTestCustomer] = useState<TestChatCustomerContext>({ mode: "none" });
  const [lastTestedFingerprint, setLastTestedFingerprint] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const turnsRef = useRef<TestChatTurn[]>(turns);
  const sendingRef = useRef(sending);
  const testCustomerRef = useRef<TestChatCustomerContext>(testCustomer);
  const seqRef = useRef(0);
  const objectUrlsRef = useRef<Set<string>>(new Set());

  const currentFingerprint = useMemo(() => behaviorFingerprint(behavior), [behavior]);
  const settingsChangedSinceLastReply = Boolean(
    lastTestedFingerprint && turns.length > 0 && lastTestedFingerprint !== currentFingerprint,
  );

  useEffect(() => {
    turnsRef.current = turns;
    sendingRef.current = sending;
    testCustomerRef.current = testCustomer;
  }, [turns, sending, testCustomer]);

  const pruneUnusedObjectUrls = useCallback((activeTurns: TestChatTurn[]) => {
    const active = new Set<string>();
    for (const turn of activeTurns) {
      if (turn.role === "customer" && turn.mediaUrl) {
        active.add(turn.mediaUrl);
      }
    }
    for (const url of [...objectUrlsRef.current]) {
      if (!active.has(url)) {
        URL.revokeObjectURL(url);
        objectUrlsRef.current.delete(url);
      }
    }
  }, []);

  const registerObjectUrl = useCallback((blob: Blob) => {
    const url = URL.createObjectURL(blob);
    objectUrlsRef.current.add(url);
    return url;
  }, []);

  useEffect(() => {
    const urls = objectUrlsRef.current;
    return () => {
      abortRef.current?.abort();
      for (const url of urls) {
        URL.revokeObjectURL(url);
      }
      urls.clear();
    };
  }, []);

  const stop = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    sendingRef.current = false;
    setSending(false);
    setSendingKind(null);
  }, []);

  const reset = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    sendingRef.current = false;
    turnsRef.current = [];
    setSending(false);
    setSendingKind(null);
    setTurns([]);
    setLastTestedFingerprint(null);
    pruneUnusedObjectUrls([]);
  }, [pruneUnusedObjectUrls]);

  const executeSend = useCallback(
    async (
      payload: TestChatRetryPayload,
      options?: { replaceLastTurn?: boolean },
    ) => {
      if (sendingRef.current) return;

      const baseTurns = options?.replaceLastTurn ? dropLastExchange(turnsRef.current) : turnsRef.current;
      const history = buildSyntheticHistory(baseTurns);
      const simulatedPayments = buildSimulatedPayments(baseTurns);
      const customerTurnId = `c-${++seqRef.current}`;
      const mediaUrl = payload.blob ? registerObjectUrl(payload.blob) : undefined;
      const customerDisplayText =
        payload.kind === "text"
          ? payload.text
          : payload.kind === "image"
            ? (payload.caption ?? payload.text ?? "")
            : "";

      const customerTurn: TestChatTurn = {
        id: customerTurnId,
        role: "customer",
        kind: payload.kind,
        text: customerDisplayText,
        ...(payload.caption !== undefined ? { caption: payload.caption } : {}),
        ...(mediaUrl ? { mediaUrl } : {}),
        ...(payload.blob ? { mediaBlob: payload.blob } : {}),
        ...(payload.mimeType ? { mimeType: payload.mimeType } : {}),
        ...(payload.fileName ? { fileName: payload.fileName } : {}),
        ...(payload.durationSec !== undefined ? { durationSec: payload.durationSec } : {}),
        ...(payload.waveform ? { waveform: payload.waveform } : {}),
        createdAt: Date.now(),
      };

      const optimistic = [...baseTurns, customerTurn].slice(-MAX_TEST_CHAT_TURNS);
      turnsRef.current = optimistic;
      setTurns(optimistic);
      pruneUnusedObjectUrls(optimistic);

      const controller = new AbortController();
      abortRef.current = controller;
      sendingRef.current = true;
      setSending(true);
      setSendingKind(payload.kind);

      const activeCustomer = testCustomerRef.current;

      try {
        let response: Response;
        if (payload.kind === "text") {
          response = await fetch(`${apiBase}/knowledge/test`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              message: payload.text,
              history,
              ...(activeCustomer.mode !== "none" ? { testCustomer: activeCustomer } : {}),
              ...(simulatedPayments.length > 0 ? { simulatedPayments } : {}),
              ...(hasUnsavedDraft ? { behavior } : {}),
            }),
            cache: "no-store",
            signal: controller.signal,
          });
        } else {
          const form = new FormData();
          form.set("kind", payload.kind);
          if (payload.blob) {
            const fallbackExt = extensionForMime(payload.mimeType || (payload.kind === "voice" ? "audio/ogg" : "image/jpeg"));
            const filename = payload.fileName?.trim() || `${payload.kind}.${fallbackExt}`;
            form.set("file", payload.blob, filename);
          }
          const caption = (payload.caption ?? payload.text ?? "").trim();
          if (caption) form.set("caption", caption);
          if (history.length > 0) form.set("history", JSON.stringify(history));
          if (activeCustomer.mode !== "none") form.set("testCustomer", JSON.stringify(activeCustomer));
          if (simulatedPayments.length > 0) form.set("simulatedPayments", JSON.stringify(simulatedPayments));
          if (hasUnsavedDraft) form.set("behavior", JSON.stringify(behavior));

          response = await fetch(`${apiBase}/knowledge/test`, {
            method: "POST",
            body: form,
            cache: "no-store",
            signal: controller.signal,
          });
        }

        const data = (await response.json()) as TestChatApiResponse & { error?: string };
        if (!response.ok) throw new Error(data.error ?? "Request failed.");
        if (controller.signal.aborted) return;

        // Hydrate server-extracted voice/image metadata onto the customer turn so bubbles & follow-up history reflect it
        const hydratedTurns = turnsRef.current.map((turn) => {
          if (turn.id !== customerTurnId || turn.role !== "customer") return turn;
          return {
            ...turn,
            ...(data.voice ? { voiceMeta: data.voice } : {}),
            ...(data.image ? { imageMeta: data.image } : {}),
          };
        });

        const assistantTurn: TestChatTurn = {
          id: `a-${++seqRef.current}`,
          role: "assistant",
          customerMessage:
            data.voice?.transcript?.trim() ||
            customerDisplayText ||
            (payload.kind === "voice" ? "[Voice message]" : "[Image]"),
          result: data,
          tone: behavior.tone,
          createdAt: Date.now(),
        };

        const nextTurns = [...hydratedTurns, assistantTurn].slice(-MAX_TEST_CHAT_TURNS);
        turnsRef.current = nextTurns;
        setTurns(nextTurns);
        pruneUnusedObjectUrls(nextTurns);
        setLastTestedFingerprint(currentFingerprint);
      } catch (error) {
        if (controller.signal.aborted || (error instanceof DOMException && error.name === "AbortError")) {
          return;
        }
        const message = error instanceof Error ? error.message : "Request failed.";
        const errorTurn: TestChatTurn = {
          id: `e-${++seqRef.current}`,
          role: "error",
          customerMessage: customerDisplayText,
          message,
          retryPayload: payload,
          createdAt: Date.now(),
        };
        const nextTurns = [...turnsRef.current, errorTurn].slice(-MAX_TEST_CHAT_TURNS);
        turnsRef.current = nextTurns;
        setTurns(nextTurns);
        pruneUnusedObjectUrls(nextTurns);
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
          sendingRef.current = false;
          setSending(false);
          setSendingKind(null);
        }
      }
    },
    [apiBase, behavior, currentFingerprint, hasUnsavedDraft, pruneUnusedObjectUrls, registerObjectUrl],
  );

  const sendText = useCallback(
    async (rawText: string, options?: { replaceLastTurn?: boolean }) => {
      const text = rawText.trim().slice(0, 2000);
      if (!text) return;
      await executeSend({ kind: "text", text }, options);
    },
    [executeSend],
  );

  const sendVoice = useCallback(
    async (
      voice: { blob: Blob; mimeType: string; fileName?: string; durationSec: number; waveform: number[] },
      options?: { replaceLastTurn?: boolean },
    ) => {
      await executeSend(
        {
          kind: "voice",
          text: "",
          blob: voice.blob,
          mimeType: voice.mimeType,
          fileName: voice.fileName,
          durationSec: voice.durationSec,
          waveform: voice.waveform,
        },
        options,
      );
    },
    [executeSend],
  );

  const sendImage = useCallback(
    async (
      image: { file: Blob; mimeType?: string; fileName?: string; caption?: string },
      options?: { replaceLastTurn?: boolean },
    ) => {
      const caption = image.caption?.trim().slice(0, 2000) ?? "";
      await executeSend(
        {
          kind: "image",
          text: caption,
          caption,
          blob: image.file,
          mimeType: image.mimeType || image.file.type || "image/jpeg",
          fileName: image.fileName || (image.file instanceof File ? image.file.name : "receipt.jpg"),
        },
        options,
      );
    },
    [executeSend],
  );

  const rerunLast = useCallback(() => {
    const lastCustomer = [...turnsRef.current].reverse().find((turn) => turn.role === "customer");
    if (!lastCustomer || lastCustomer.role !== "customer") return;
    if (lastCustomer.kind === "voice" && lastCustomer.mediaBlob) {
      void sendVoice(
        {
          blob: lastCustomer.mediaBlob,
          mimeType: lastCustomer.mimeType || lastCustomer.mediaBlob.type || "audio/ogg",
          fileName: lastCustomer.fileName,
          durationSec: lastCustomer.durationSec ?? 1,
          waveform: lastCustomer.waveform ?? [],
        },
        { replaceLastTurn: true },
      );
      return;
    }
    if (lastCustomer.kind === "image" && lastCustomer.mediaBlob) {
      void sendImage(
        {
          file: lastCustomer.mediaBlob,
          mimeType: lastCustomer.mimeType || lastCustomer.mediaBlob.type || "image/jpeg",
          fileName: lastCustomer.fileName,
          caption: lastCustomer.caption ?? lastCustomer.text,
        },
        { replaceLastTurn: true },
      );
      return;
    }
    void sendText(lastCustomer.text, { replaceLastTurn: true });
  }, [sendImage, sendText, sendVoice]);

  const retryTurn = useCallback(
    (turn: Extract<TestChatTurn, { role: "error" }>) => {
      if (turn.retryPayload) {
        void executeSend(turn.retryPayload, { replaceLastTurn: true });
        return;
      }
      if (turn.customerMessage) {
        void sendText(turn.customerMessage, { replaceLastTurn: true });
      }
    },
    [executeSend, sendText],
  );

  const simulatedPayments = useMemo(() => buildSimulatedPayments(turns), [turns]);

  return useMemo(
    () => ({
      turns,
      simulatedPayments,
      sending,
      sendingKind,
      testCustomer,
      setTestCustomer,
      settingsChangedSinceLastReply,
      send: sendText,
      sendText,
      sendVoice,
      sendImage,
      rerunLast,
      retryTurn,
      stop,
      reset,
    }),
    [
      turns,
      simulatedPayments,
      sending,
      sendingKind,
      testCustomer,
      settingsChangedSinceLastReply,
      sendText,
      sendVoice,
      sendImage,
      rerunLast,
      retryTurn,
      stop,
      reset,
    ],
  );
}

export type AiTestChatController = ReturnType<typeof useAiTestChat>;

function TurnDiagnostics({
  result,
  toneClass,
}: {
  result: TestChatApiResponse;
  toneClass: string;
}) {
  const { t } = useI18n();
  const confidence = result.confidence ?? result.decision.confidence;
  const isRule = result.resolvedBy === "rule";
  const timings = result.timingsMs;
  const hasAnyMetric =
    (!isRule && confidence != null) ||
    result.sources.length > 0 ||
    timings?.endToEnd != null ||
    (timings?.providerAttempts?.length ?? 0) > 0;

  if (!hasAnyMetric) return null;

  const sourceCountLabel =
    result.sources.length === 1 ? t("ai.testChat.sourceSingular") : t("ai.testChat.sourcePlural");

  const summaryParts: string[] = [];
  if (!isRule && confidence != null) summaryParts.push(`${Math.round(confidence * 100)}%`);
  if (result.sources.length > 0) summaryParts.push(`${result.sources.length} ${sourceCountLabel}`);
  if (timings?.endToEnd != null) summaryParts.push(formatAiLatency(timings.endToEnd));

  return (
    <details className="group mt-1.5 border-t border-black/8 pt-1.5 dark:border-white/10">
      <summary
        className={cn(
          "flex min-h-5 cursor-pointer list-none items-center justify-between gap-2 text-[11px] font-medium tabular-nums select-none [&::-webkit-details-marker]:hidden",
          toneClass,
        )}
      >
        <span className="truncate">{summaryParts.join(" · ") || t("ai.testChat.details")}</span>
        <ChevronDown className="size-3.5 shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="mt-2 space-y-2 text-xs">
        {!isRule && !result.image && (
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold opacity-85">{t("ai.sources")}</p>
            {result.sources.length > 0 ? (
              <div className="space-y-1.5">
                {result.sources.map((source, index) => (
                  <div
                    key={`${source.title}-${index}`}
                    className="rounded-xl border border-black/8 bg-[#F8F9FA] px-2.5 py-2 text-[#111B21] dark:border-white/10 dark:bg-black/25 dark:text-[#E9EDEF]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-semibold">{source.title}</span>
                      <span className="shrink-0 text-[11px] tabular-nums opacity-75">
                        {Math.round(source.score * 100)}%
                      </span>
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug opacity-80">{source.excerpt}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[11px] opacity-75">{t("ai.noSources")}</p>
            )}
          </div>
        )}

        {timings && (
          <div className="space-y-1 rounded-xl border border-black/8 bg-[#F8F9FA] px-2.5 py-2 text-[11px] text-[#3B4A54] dark:border-white/10 dark:bg-black/25 dark:text-[#CBD5E1]">
            <div className="grid grid-cols-2 gap-x-3 gap-y-1">
              {(
                [
                  ["ai.timing.preflight", "preflight"],
                  ["ai.timing.mediaExtraction", "mediaExtraction"],
                  ["ai.timing.embedding", "embedding"],
                  ["ai.timing.retrieval", "retrieval"],
                  ["ai.timing.generation", "generation"],
                ] as const
              )
                .filter(([, key]) => timings[key] != null)
                .map(([labelKey, key]) => (
                  <span key={key} className="flex justify-between gap-2">
                    <span className="opacity-75">{t(labelKey)}</span>
                    <span className="font-medium tabular-nums">{formatAiLatency(timings[key])}</span>
                  </span>
                ))}
            </div>
            {timings.providerAttempts?.map((attempt, index) => (
              <div
                key={`${attempt.provider}-${attempt.model}-${index}`}
                className="flex items-center justify-between gap-2 border-t border-black/8 pt-1 dark:border-white/10"
              >
                <span className="truncate opacity-85">
                  {attempt.provider} / {attempt.model}
                </span>
                <span className="shrink-0 font-medium tabular-nums">
                  {attempt.outcome === "success" ? formatAiLatency(attempt.durationMs) : t("inbox.failed")}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </details>
  );
}

type StagedImage = {
  file: File;
  mimeType: string;
  previewUrl: string;
};

/**
 * Mobile WhatsApp-styled interactive AI sandbox test chat card.
 * Shared across the sticky desktop sidebar (`variant="card"`) and mobile drawer (`variant="sheet"`).
 */
export const AiTestChatCard = memo(function AiTestChatCard({
  variant,
  chat,
  behavior,
  lengthLabel,
  toneLabel,
  hasUnsavedDraft,
  autoOn,
  setupReady,
  suggestions,
  apiBase = "/api/company-ai",
  companyName,
  companyLogoUrl,
  viewerAvatar,
  voiceProviderConfigured,
  visionProviderConfigured,
  onClose,
  onNavigateHealth,
}: {
  variant: "card" | "sheet";
  chat: AiTestChatController;
  behavior: TestChatBehaviorSnapshot;
  lengthLabel: string;
  toneLabel: string;
  hasUnsavedDraft: boolean;
  autoOn: boolean;
  setupReady: boolean;
  suggestions: TestChatSuggestion[];
  apiBase?: string;
  companyName?: string;
  companyLogoUrl?: string | null;
  viewerAvatar?: { id: string; name: string; avatarStyle: AvatarStyleId } | null;
  voiceProviderConfigured?: boolean;
  visionProviderConfigured?: boolean;
  onClose?: () => void;
  onNavigateHealth?: () => void;
}) {
  const { t } = useI18n();
  const [inputText, setInputText] = useState("");
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [stagedImage, setStagedImage] = useState<StagedImage | null>(null);
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [capturingScreenshot, setCapturingScreenshot] = useState(false);

  const inputId = useId();
  const captureRootRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const composerRegionRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const stagedUrlRef = useRef<string | null>(null);

  const clearStagedImage = useCallback(() => {
    if (stagedUrlRef.current) {
      URL.revokeObjectURL(stagedUrlRef.current);
      stagedUrlRef.current = null;
    }
    setStagedImage(null);
  }, []);

  useEffect(() => {
    return () => {
      if (stagedUrlRef.current) {
        URL.revokeObjectURL(stagedUrlRef.current);
        stagedUrlRef.current = null;
      }
    };
  }, []);

  const recorder = useWhatsAppVoiceRecorder({
    onRecorded: useCallback(
      (payload) => {
        setMediaNotice(null);
        void chat.sendVoice({
          blob: payload.blob,
          mimeType: payload.mimeType,
          durationSec: payload.durationSec,
          waveform: payload.waveform,
        });
      },
      [chat],
    ),
    onError: useCallback((message: string) => {
      setMediaNotice(message);
    }, []),
  });

  useEffect(() => {
    const viewport = scrollRef.current;
    if (!viewport) return;
    const reducedMotion =
      typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    viewport.scrollTo({
      top: viewport.scrollHeight,
      behavior: reducedMotion || chat.turns.length <= 1 ? "auto" : "smooth",
    });
  }, [chat.turns.length, chat.sending]);

  const stageImageFile = useCallback(
    async (rawFile: File) => {
      setMediaNotice(null);
      const prepared = await prepareTestImageFile(rawFile);
      if (prepared.error || !prepared.file) {
        setMediaNotice(prepared.error ?? "Could not load image.");
        return;
      }
      if (stagedUrlRef.current) {
        URL.revokeObjectURL(stagedUrlRef.current);
      }
      const previewUrl = URL.createObjectURL(prepared.file);
      stagedUrlRef.current = previewUrl;
      setStagedImage({
        file: prepared.file,
        mimeType: prepared.mimeType,
        previewUrl,
      });
    },
    [],
  );

  const handleAudioFile = useCallback(
    async (file: File) => {
      setMediaNotice(null);
      const problem = validateTestAudioFile(file);
      if (problem) {
        setMediaNotice(problem);
        return;
      }
      const { waveform, durationSec } = await extractAudioWaveform(file, 32);
      void chat.sendVoice({
        blob: file,
        mimeType: file.type || "audio/ogg",
        fileName: file.name,
        durationSec: Math.max(1, Math.round(durationSec || 2)),
        waveform,
      });
    },
    [chat],
  );

  useEffect(() => {
    if (!emojiOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!composerRegionRef.current?.contains(event.target as Node | null)) {
        setEmojiOpen(false);
      }
    };
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") setEmojiOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [emojiOpen]);

  const insertEmojiAtCursor = useCallback((emoji: string) => {
    const el = textareaRef.current;
    setInputText((prev) => {
      const start = el?.selectionStart ?? prev.length;
      const end = el?.selectionEnd ?? prev.length;
      const next = (prev.slice(0, start) + emoji + prev.slice(end)).slice(0, 2000);
      const caret = Math.min(next.length, start + emoji.length);
      window.requestAnimationFrame(() => {
        if (!textareaRef.current) return;
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(caret, caret);
      });
      return next;
    });
  }, []);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (chat.sending) return;
    setMediaNotice(null);
    setEmojiOpen(false);
    const text = inputText.trim();

    if (stagedImage) {
      const current = stagedImage;
      setInputText("");
      clearStagedImage();
      void chat.sendImage({
        file: current.file,
        mimeType: current.mimeType,
        fileName: current.file.name,
        caption: text,
      });
      return;
    }

    if (!text) return;
    setInputText("");
    void chat.sendText(text);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (event.nativeEvent.isComposing || event.keyCode === 229) return;
      if (!chat.sending && (inputText.trim() || stagedImage)) {
        formRef.current?.requestSubmit();
      }
    }
  };

  const handlePaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const items = Array.from(event.clipboardData?.items ?? []);
    const imageItem = items.find((item) => item.type.startsWith("image/"));
    if (imageItem) {
      const file = imageItem.getAsFile();
      if (file) {
        event.preventDefault();
        void stageImageFile(file);
      }
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragOver(false);
    const file = event.dataTransfer.files?.[0];
    if (!file) return;
    if (file.type.startsWith("image/") || /\.(jpg|jpeg|png|webp)$/i.test(file.name)) {
      void stageImageFile(file);
    } else if (
      file.type.startsWith("audio/") ||
      /\.(ogg|opus|webm|mp3|m4a|aac|wav|amr)$/i.test(file.name)
    ) {
      void handleAudioFile(file);
    } else {
      setMediaNotice("Drop a JPG/PNG/WebP screenshot or an audio file.");
    }
  };

  const languageLabel =
    behavior.defaultLanguage === "en"
      ? "English"
      : behavior.defaultLanguage === "ur"
        ? "Roman Urdu"
        : "اردو";

  const displayName = companyName?.trim() || t("ai.testChat");
  const companyInitial = displayName.charAt(0).toUpperCase();
  const hasComposerContent = Boolean(inputText.trim() || stagedImage);

  const avatarInfo = useMemo(() => {
    const base = customerAvatarSeed(chat.testCustomer);
    if (chat.testCustomer.mode === "sample") {
      return { seed: base.seed, label: t("ai.testChat.sampleCustomerName") };
    }
    if (chat.testCustomer.mode === "none") {
      return { seed: base.seed, label: t("ai.testChat.genericShort") };
    }
    return base;
  }, [chat.testCustomer, t]);

  const handleSaveScreenshot = useCallback(async () => {
    if (capturingScreenshot || chat.turns.length === 0 || !captureRootRef.current) return;
    setCapturingScreenshot(true);
    try {
      await captureTestChatLongScreenshot(captureRootRef.current, {
        companyName: displayName,
        customerName: avatarInfo.label,
      });
      toast.success(t("ai.testChat.screenshotSaved"));
    } catch {
      toast.error(t("ai.testChat.screenshotFailed"));
    } finally {
      setCapturingScreenshot(false);
    }
  }, [avatarInfo.label, capturingScreenshot, chat.turns.length, displayName, t]);

  const handleExportMarkdown = useCallback(() => {
    if (chat.turns.length === 0) return;
    try {
      downloadTestChatMarkdown({
        companyName: displayName,
        autoOn,
        setupReady,
        hasUnsavedDraft,
        lengthLabel,
        toneLabel,
        voiceProviderConfigured,
        visionProviderConfigured,
        behavior,
        customer: chat.testCustomer,
        customerLabel: avatarInfo.label,
        turns: chat.turns,
      });
      toast.success(t("ai.testChat.markdownSaved"));
    } catch {
      toast.error(t("ai.testChat.markdownFailed"));
    }
  }, [
    autoOn,
    avatarInfo.label,
    behavior,
    chat.testCustomer,
    chat.turns,
    displayName,
    hasUnsavedDraft,
    lengthLabel,
    setupReady,
    t,
    toneLabel,
    visionProviderConfigured,
    voiceProviderConfigured,
  ]);

  const thinkingLabel =
    chat.sendingKind === "voice"
      ? t("ai.testChat.transcribingVoice")
      : chat.sendingKind === "image"
        ? t("ai.testChat.readingImage")
        : t("ai.testChat.thinking");

  return (
    <div
      ref={captureRootRef}
      className={cn(
        "flex flex-col overflow-hidden bg-[#EFEAE2] dark:bg-[#0B141A]",
        variant === "card"
          ? "h-[clamp(560px,calc(100dvh-100px),760px)] rounded-[28px] border border-black/10 shadow-[0_8px_30px_rgba(17,27,33,0.08)] dark:border-white/10"
          : "h-full min-h-0 flex-1",
      )}
    >
      {/* Mobile WhatsApp Header */}
      <div className="flex items-center gap-2.5 border-b border-[#E9EDEF] bg-white px-3 py-2.5 text-[#111B21] dark:border-white/10 dark:bg-[#1F2C34] dark:text-[#E9EDEF]">
        {variant === "sheet" && onClose && (
          <button
            type="button"
            data-chat-capture-hide
            onClick={onClose}
            aria-label={t("ai.testChat.back")}
            title={t("ai.testChat.back")}
            className="inline-flex size-9 shrink-0 items-center justify-center rounded-full text-[#54656F] transition hover:bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-[#D1D7DB] dark:hover:bg-white/10"
          >
            <ArrowLeft className="size-5 rtl:rotate-180" aria-hidden="true" />
          </button>
        )}

        {/* Header avatar (company logo, else logged-in user avatar) */}
        <div className="relative size-9 shrink-0">
          {companyLogoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={companyLogoUrl}
              alt={displayName}
              className="size-9 rounded-full bg-white object-contain p-0.5 ring-1 ring-black/10"
            />
          ) : viewerAvatar?.id ? (
            <DicebearAvatar
              userId={viewerAvatar.id}
              avatarStyle={resolveAvatarStyle(viewerAvatar.avatarStyle)}
              size={36}
              alt={displayName}
              fallbackInitial={viewerAvatar.name || companyInitial}
              className="size-9 outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10"
            />
          ) : companyName?.trim() ? (
            <div className="grid size-9 place-items-center rounded-full bg-[#111B21] text-sm font-bold text-white dark:bg-[#00A884] dark:text-[#111B21]">
              {companyInitial}
            </div>
          ) : (
            <svg viewBox="0 0 36 36" aria-hidden="true" className="size-9 rounded-full shadow-xs">
              <circle cx="18" cy="18" r="18" fill="#25D366" />
              <path d={WHATSAPP_ICON_PATH} fill="#ffffff" transform="translate(7.6 7.45) scale(0.875)" />
            </svg>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <h2 className="truncate text-[15px] font-semibold tracking-tight">{displayName}</h2>
            {hasUnsavedDraft && (
              <span className="shrink-0 rounded-full bg-[#E9F9C8] px-2 py-0.5 text-[10px] font-semibold text-[#1D3B2E] dark:bg-lime-400/20 dark:text-lime-200">
                {t("ai.testChat.draftBadge")}
              </span>
            )}
          </div>
          <p className="flex items-center gap-1.5 truncate text-[11.5px] text-[#667781] dark:text-[#8696A0]">
            <span
              className={cn("size-1.5 shrink-0 rounded-full", autoOn ? "bg-[#25D366]" : "bg-neutral-400")}
              aria-hidden="true"
            />
            <span className="truncate">
              {autoOn ? t("ai.testChat.sandboxLive") : t("ai.testChat.sandboxPaused")}
            </span>
          </p>
        </div>

        <div data-chat-capture-hide className="flex shrink-0 items-center gap-0.5">
          {chat.turns.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger
                disabled={capturingScreenshot}
                aria-label={capturingScreenshot ? t("ai.testChat.savingScreenshot") : t("ai.testChat.exportChat")}
                title={capturingScreenshot ? t("ai.testChat.savingScreenshot") : t("ai.testChat.exportChat")}
                className="inline-flex size-9 items-center justify-center rounded-full text-[#54656F] transition hover:bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-55 dark:text-[#D1D7DB] dark:hover:bg-white/10"
              >
                {capturingScreenshot ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Download className="size-4" aria-hidden="true" />
                )}
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60 rounded-xl p-1.5">
                <DropdownMenuItem
                  disabled={capturingScreenshot}
                  onClick={() => void handleSaveScreenshot()}
                  className="rounded-lg px-2 py-1.5 text-xs"
                >
                  {capturingScreenshot ? (
                    <Loader2 className="me-1.5 size-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <ImageDown className="me-1.5 size-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {capturingScreenshot ? t("ai.testChat.savingScreenshot") : t("ai.testChat.exportImage")}
                  </span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={handleExportMarkdown}
                  className="rounded-lg px-2 py-1.5 text-xs"
                >
                  <FileText className="me-1.5 size-3.5" aria-hidden="true" />
                  <span>{t("ai.testChat.exportMarkdown")}</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          {chat.turns.length > 0 && (
            <button
              type="button"
              onClick={chat.reset}
              aria-label={t("ai.testChat.reset")}
              title={t("ai.testChat.reset")}
              className="inline-flex size-9 items-center justify-center rounded-full text-[#54656F] transition hover:bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-[#D1D7DB] dark:hover:bg-white/10"
            >
              <RotateCcw className="size-4" aria-hidden="true" />
            </button>
          )}

          {/* Overflow menu: Export + Reset + Checks */}
          {(chat.turns.length > 0 || onNavigateHealth) && (
            <DropdownMenu>
              <DropdownMenuTrigger
                aria-label={t("ai.testChat.moreOptions")}
                title={t("ai.testChat.moreOptions")}
                className="inline-flex size-9 items-center justify-center rounded-full text-[#54656F] transition hover:bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-[#D1D7DB] dark:hover:bg-white/10"
              >
                <MoreVertical className="size-[18px]" aria-hidden="true" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60 rounded-xl p-1.5">
                {chat.turns.length > 0 && (
                  <DropdownMenuItem
                    disabled={capturingScreenshot}
                    onClick={() => void handleSaveScreenshot()}
                    className="rounded-lg px-2 py-1.5 text-xs"
                  >
                    {capturingScreenshot ? (
                      <Loader2 className="me-1.5 size-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <ImageDown className="me-1.5 size-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {capturingScreenshot ? t("ai.testChat.savingScreenshot") : t("ai.testChat.exportImage")}
                    </span>
                  </DropdownMenuItem>
                )}
                {chat.turns.length > 0 && (
                  <DropdownMenuItem
                    onClick={handleExportMarkdown}
                    className="rounded-lg px-2 py-1.5 text-xs"
                  >
                    <FileText className="me-1.5 size-3.5" aria-hidden="true" />
                    <span>{t("ai.testChat.exportMarkdown")}</span>
                  </DropdownMenuItem>
                )}
                {chat.turns.length > 0 && (
                  <DropdownMenuItem
                    onClick={chat.reset}
                    className="rounded-lg px-2 py-1.5 text-xs"
                  >
                    <RotateCcw className="me-1.5 size-3.5" aria-hidden="true" />
                    <span>{t("ai.testChat.reset")}</span>
                  </DropdownMenuItem>
                )}
                {onNavigateHealth && (
                  <DropdownMenuItem
                    onClick={onNavigateHealth}
                    className="rounded-lg px-2 py-1.5 text-xs"
                  >
                    <CircleAlert className="me-1.5 size-3.5" aria-hidden="true" />
                    <span>{t("ai.testChat.viewSetup")}</span>
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>

      {/* Slim Single-Line Live Config Strip */}
      <div
        data-chat-capture-strip
        className="flex items-center gap-1.5 overflow-x-auto border-b border-[#E9EDEF] bg-[#F7F8FA] px-3 py-1.5 [scrollbar-width:none] dark:border-white/10 dark:bg-[#182229]"
      >
        <span className="inline-flex shrink-0 items-center rounded-full border border-black/8 bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#3B4A54] dark:border-white/10 dark:bg-[#202C33] dark:text-[#D1D7DB]">
          {toneLabel}
        </span>
        <span className="inline-flex shrink-0 items-center rounded-full border border-black/8 bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#3B4A54] dark:border-white/10 dark:bg-[#202C33] dark:text-[#D1D7DB]">
          {lengthLabel}
        </span>
        <span className="inline-flex shrink-0 items-center rounded-full border border-black/8 bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#3B4A54] dark:border-white/10 dark:bg-[#202C33] dark:text-[#D1D7DB]">
          {languageLabel}
        </span>
        {behavior.noPricing && (
          <span className="inline-flex shrink-0 items-center rounded-full border border-amber-300/80 bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-900 dark:border-amber-500/35 dark:bg-amber-950/50 dark:text-amber-200">
            {t("ai.testChat.noPricesChip")}
          </span>
        )}
        {behavior.blockedTopics.length > 0 && (
          <span className="inline-flex shrink-0 items-center rounded-full border border-black/8 bg-white px-2.5 py-0.5 text-[11px] font-medium tabular-nums text-[#3B4A54] dark:border-white/10 dark:bg-[#202C33] dark:text-[#D1D7DB]">
            {behavior.blockedTopics.length} {t("ai.testChat.blockedCount")}
          </span>
        )}
        {!behavior.voiceTranscriptionEnabled && (
          <span className="inline-flex shrink-0 items-center rounded-full border border-black/10 bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#667781] dark:border-white/10 dark:bg-[#202C33] dark:text-[#8696A0]">
            {t("ai.testChat.voiceOffChip")}
          </span>
        )}
        {behavior.paymentReceiptMode !== "assist_confirm" && (
          <span className="inline-flex shrink-0 items-center rounded-full border border-emerald-600/25 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/45 dark:text-emerald-200">
            {behavior.paymentReceiptMode === "auto_record"
              ? t("ai.testChat.receiptsAutoChip")
              : t("ai.testChat.receiptsOffChip")}
          </span>
        )}
      </div>

      {/* Setup incomplete banner */}
      {!setupReady && (
        <div
          data-chat-capture-hide
          className="flex items-start gap-2 border-b border-amber-200 bg-amber-50/95 px-3.5 py-2 text-xs text-amber-950 dark:border-amber-500/30 dark:bg-amber-950/60 dark:text-amber-100"
        >
          <CircleAlert className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden="true" />
          <p className="min-w-0 flex-1 leading-snug">
            {t("ai.testChat.setupIncomplete")}{" "}
            <a
              href="#sec-health"
              onClick={(event) => {
                if (onNavigateHealth) {
                  event.preventDefault();
                  onNavigateHealth();
                }
              }}
              className="font-semibold underline underline-offset-2 hover:opacity-80"
            >
              {t("ai.testChat.viewSetup")}
            </a>
          </p>
        </div>
      )}

      {/* WhatsApp Wallpaper Chat Canvas */}
      <div
        data-chat-capture-canvas
        onDragOver={(event) => {
          event.preventDefault();
          if (!dragOver) setDragOver(true);
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            setDragOver(false);
          }
        }}
        onDrop={handleDrop}
        className="wa-chat-wallpaper relative flex min-h-0 flex-1 flex-col"
      >
        {/* Pinned Customer Simulator Card */}
        <div className="relative z-20 px-2.5 pt-2 pb-1">
          <WhatsAppCustomerSimulatorCard
            apiBase={apiBase}
            value={chat.testCustomer}
            simulatedPayments={chat.simulatedPayments}
            onChange={chat.setTestCustomer}
          />
        </div>

        {dragOver && (
          <div
            data-chat-capture-hide
            className="pointer-events-none absolute inset-2 z-40 flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[#00A884] bg-[#EFEAE2]/90 text-center backdrop-blur-[2px] dark:bg-[#0B141A]/90"
          >
            <ImagePlus className="size-7 text-[#00A884]" aria-hidden="true" />
            <p className="text-sm font-semibold text-[#111B21] dark:text-[#E9EDEF]">
              {t("ai.testChat.dropToTest")}
            </p>
          </div>
        )}

        <div
          ref={scrollRef}
          data-chat-capture-scroll
          className="wa-chat-scroll flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-3 py-3"
        >
          {/* WhatsApp Date Separator Pill */}
          <div className="mb-3 flex justify-center">
            <span className="rounded-lg bg-white/95 px-3 py-1 text-[11.5px] font-medium text-[#54656F] shadow-[0_1px_1px_rgba(11,20,26,0.08)] dark:bg-[#182229] dark:text-[#8696A0]">
              {t("ai.testChat.today")}
            </span>
          </div>

          {chat.turns.length === 0 ? (
            <div className="my-auto flex flex-col items-center justify-center gap-3.5 py-4 text-center">
              <div className="max-w-[300px] space-y-1.5 rounded-xl bg-[#FFF5C4]/95 px-4 py-3 text-[#3B4A54] shadow-[0_1px_1px_rgba(11,20,26,0.08)] dark:bg-[#182229] dark:text-[#FFD279]">
                <p className="text-[13px] font-semibold">{t("ai.testChat.emptyTitle")}</p>
                <p className="text-[11.5px] leading-relaxed opacity-90">{t("ai.testChat.emptyDesc")}</p>
              </div>
              <div className="flex w-full max-w-[320px] flex-wrap justify-center gap-2">
                {suggestions.map((suggestion) => (
                  <button
                    key={suggestion.id}
                    type="button"
                    disabled={chat.sending}
                    onClick={() => void chat.sendText(suggestion.message)}
                    className="inline-flex min-h-9 max-w-full items-center rounded-full border border-black/8 bg-white/95 px-3.5 py-1.5 text-start text-[12.5px] font-medium text-[#111B21] shadow-[0_1px_1px_rgba(11,20,26,0.06)] transition hover:border-[#00A884] hover:bg-[#E7FCE3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00A884] disabled:opacity-50 dark:border-white/10 dark:bg-[#202C33] dark:text-[#E9EDEF] dark:hover:bg-[#2A3942]"
                  >
                    <span className="truncate">{suggestion.label}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div
              role="log"
              aria-live="polite"
              aria-relevant="additions"
              aria-label={t("ai.testChat")}
              className="flex flex-col gap-2"
            >
              {chat.turns.map((turn, index) => {
                const prevRole = index > 0 ? chat.turns[index - 1]!.role : null;
                const isFirstInGroup = prevRole !== turn.role;

                if (turn.role === "customer") {
                  if (turn.kind === "voice") {
                    return (
                      <WhatsAppVoiceBubble
                        key={turn.id}
                        mediaUrl={turn.mediaUrl}
                        durationSec={turn.durationSec}
                        waveform={turn.waveform}
                        voiceMeta={turn.voiceMeta}
                        createdAt={turn.createdAt}
                        showTail={isFirstInGroup}
                        avatarSeed={avatarInfo.seed}
                        avatarLabel={avatarInfo.label}
                      />
                    );
                  }
                  if (turn.kind === "image") {
                    return (
                      <WhatsAppImageBubble
                        key={turn.id}
                        mediaUrl={turn.mediaUrl}
                        caption={turn.caption ?? turn.text}
                        fileName={turn.fileName}
                        createdAt={turn.createdAt}
                        showTail={isFirstInGroup}
                      />
                    );
                  }
                  const largeEmoji = isLargeEmojiOnly(turn.text);
                  return (
                    <div
                      key={turn.id}
                      className={cn(
                        "relative max-w-[85%] self-end rounded-[12px] bg-[#D9FDD3] px-3 py-1.5 text-[#111B21] shadow-[0_1px_1px_rgba(11,20,26,0.12)] dark:bg-[#005C4B] dark:text-[#E9EDEF]",
                        largeEmoji ? "text-[28px] leading-[1.2]" : "text-[14px] leading-[1.38]",
                        isFirstInGroup && "rounded-se-none",
                      )}
                    >
                      {isFirstInGroup && (
                        <svg
                          aria-hidden="true"
                          viewBox="0 0 8 13"
                          className="pointer-events-none absolute -end-[7px] top-0 h-[13px] w-[8px] text-[#D9FDD3] rtl:-scale-x-100 dark:text-[#005C4B]"
                        >
                          <path
                            fill="currentColor"
                            d="M0 0h6.467c1.191 0 1.753 1.469.879 2.275L0 11.5V0Z"
                          />
                        </svg>
                      )}
                      <p dir="auto" className="whitespace-pre-wrap break-words">
                        {turn.text}
                        <span className="inline-block w-[66px]" aria-hidden="true" />
                      </p>
                      <span
                        dir="ltr"
                        className="float-end -mt-4 ms-2 inline-flex items-center gap-1 text-[11px] tabular-nums text-[#667781] dark:text-[#A6C5BE]"
                      >
                        <span>{formatWhatsAppTime(turn.createdAt)}</span>
                        <CheckCheck className="size-3.5 text-[#53BDEB]" aria-hidden="true" />
                      </span>
                    </div>
                  );
                }

                if (turn.role === "error") {
                  return (
                    <div
                      key={turn.id}
                      className="flex items-start justify-between gap-2.5 self-stretch rounded-xl border border-red-300/80 bg-red-50/95 px-3 py-2 text-xs text-red-950 shadow-xs dark:border-red-500/35 dark:bg-red-950/65 dark:text-red-100"
                    >
                      <div className="flex min-w-0 items-start gap-2">
                        <CircleAlert className="mt-0.5 size-4 shrink-0 text-red-700 dark:text-red-300" aria-hidden="true" />
                        <p className="min-w-0 break-words leading-snug">{turn.message}</p>
                      </div>
                      <button
                        type="button"
                        disabled={chat.sending}
                        onClick={() => chat.retryTurn(turn)}
                        className="shrink-0 rounded-full bg-white/85 px-2.5 py-1 font-semibold text-red-900 hover:bg-white dark:bg-black/30 dark:text-red-100"
                      >
                        {t("ai.testChat.retry")}
                      </button>
                    </div>
                  );
                }

                const { result } = turn;
                if (result.image) {
                  return (
                    <WhatsAppPaymentResultCard
                      key={turn.id}
                      result={result}
                      imageMeta={result.image}
                      createdAt={turn.createdAt}
                      showTail={isFirstInGroup}
                      diagnostics={
                        <TurnDiagnostics
                          result={result}
                          toneClass="text-[#54656F] dark:text-[#8696A0]"
                        />
                      }
                    />
                  );
                }

                const kind = result.decision.kind;
                const isRule = result.resolvedBy === "rule";
                const timeText = formatWhatsAppTime(turn.createdAt);

                if (kind === "skip") {
                  return (
                    <div
                      key={turn.id}
                      className="inline-flex max-w-full items-center gap-1.5 self-center rounded-lg bg-white/95 px-3 py-1 text-[11.5px] font-medium text-[#54656F] shadow-[0_1px_1px_rgba(11,20,26,0.08)] dark:bg-[#182229] dark:text-[#8696A0]"
                    >
                      <span>
                        {t("ai.testChat.noReplySent")} · {describeSkipReason(result.decision.reason)}
                      </span>
                      {result.timingsMs?.endToEnd != null && (
                        <span className="tabular-nums opacity-75">
                          · {formatAiLatency(result.timingsMs.endToEnd)}
                        </span>
                      )}
                    </div>
                  );
                }

                if (kind === "handoff") {
                  return (
                    <div
                      key={turn.id}
                      className={cn(
                        "relative max-w-[92%] self-start rounded-[12px] border border-amber-300/80 bg-[#FFFDF5] px-3 py-2.5 text-[#3B2E11] shadow-[0_1px_1px_rgba(11,20,26,0.08)] dark:border-amber-500/35 dark:bg-[#232018] dark:text-amber-100",
                        isFirstInGroup && "rounded-ss-[2px]",
                      )}
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <ShieldAlert className="size-4 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden="true" />
                        <span className="text-xs font-semibold">{t("ai.testChat.handedOff")}</span>
                        <span className="rounded-full bg-amber-200/75 px-2 py-0.5 text-[10.5px] font-medium text-amber-950 dark:bg-amber-500/25 dark:text-amber-100">
                          {describeHandoffCode(result.decision.code)}
                        </span>
                        {isRule && (
                          <span className="ms-auto inline-flex items-center gap-1 text-[10.5px] font-medium text-amber-800 dark:text-amber-200">
                            <Sparkles className="size-3" aria-hidden="true" />
                            {t("ai.testChat.instantRule")}
                          </span>
                        )}
                      </div>
                      <p dir="auto" className="mt-1.5 text-xs leading-relaxed">
                        {result.decision.reason ?? t("ai.noReplyProposed")}
                      </p>
                      <div className="mt-1 flex items-center justify-between gap-2 text-[10.5px] opacity-75">
                        <span>
                          {behavior.notificationEmails.length > 0 ? t("ai.testChat.teamAlertNote") : ""}
                        </span>
                        <span dir="ltr" className="tabular-nums">
                          {timeText}
                        </span>
                      </div>
                      <TurnDiagnostics result={result} toneClass="text-amber-900/80 dark:text-amber-200/85" />
                    </div>
                  );
                }

                const toneWord = turn.tone.charAt(0).toUpperCase() + turn.tone.slice(1);
                return (
                  <div
                    key={turn.id}
                    className={cn(
                      "relative max-w-[90%] self-start rounded-[12px] bg-white px-3 py-2 text-[14px] text-[#111B21] shadow-[0_1px_1px_rgba(11,20,26,0.1)] dark:bg-[#202C33] dark:text-[#E9EDEF]",
                      isFirstInGroup && "rounded-ss-none",
                    )}
                  >
                    {isFirstInGroup && (
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 8 13"
                        className="pointer-events-none absolute -start-[7px] top-0 h-[13px] w-[8px] text-white rtl:-scale-x-100 dark:text-[#202C33]"
                      >
                        <path
                          fill="currentColor"
                          d="M8 0H1.533C.342 0-.22 1.469.654 2.275L8 11.5V0Z"
                        />
                      </svg>
                    )}
                    <div className="mb-0.5 flex items-center justify-between gap-2 text-[10.5px] font-semibold text-[#008069] dark:text-[#25D366]">
                      <span>{isRule ? t("ai.testChat.instantRule") : `AI · ${toneWord}`}</span>
                    </div>
                    <div dir="auto" className="whitespace-pre-wrap break-words leading-[1.42]">
                      {reactNodesFromWhatsAppBody(result.proposedReply ?? t("ai.noReplyProposed"))}
                    </div>
                    <div
                      dir="ltr"
                      className="mt-0.5 flex justify-end text-[11px] tabular-nums text-[#667781] dark:text-[#8696A0]"
                    >
                      {timeText}
                    </div>
                    <TurnDiagnostics result={result} toneClass="text-[#54656F] dark:text-[#8696A0]" />
                  </div>
                );
              })}
            </div>
          )}

          {chat.sending && (
            <div data-chat-capture-hide className="mt-2 flex justify-start">
              <div className="inline-flex items-center gap-2 rounded-[12px] rounded-ss-[2px] bg-white px-3 py-2 text-xs font-medium text-[#54656F] shadow-[0_1px_1px_rgba(11,20,26,0.1)] dark:bg-[#202C33] dark:text-[#CBD5E1]">
                <span className="flex items-center gap-1" aria-hidden="true">
                  <span className="wa-typing-dot size-1.5 rounded-full bg-[#667781] dark:bg-[#8696A0]" />
                  <span className="wa-typing-dot size-1.5 rounded-full bg-[#667781] dark:bg-[#8696A0]" />
                  <span className="wa-typing-dot size-1.5 rounded-full bg-[#667781] dark:bg-[#8696A0]" />
                </span>
                <span>{thinkingLabel}</span>
              </div>
            </div>
          )}
        </div>

        {/* Settings-changed re-run bar */}
        {chat.settingsChangedSinceLastReply && !chat.sending && (
          <div
            data-chat-capture-hide
            className="flex items-center justify-between gap-2 border-t border-black/8 bg-white/90 px-3 py-1.5 text-xs backdrop-blur-xs dark:border-white/10 dark:bg-[#1F2C34]/95"
          >
            <span className="truncate text-[#54656F] dark:text-[#8696A0]">
              {t("ai.testChat.settingsChanged")}
            </span>
            <button
              type="button"
              onClick={chat.rerunLast}
              className="inline-flex min-h-7 shrink-0 items-center gap-1.5 rounded-full border border-black/12 bg-white px-3 py-0.5 font-semibold text-[#111B21] transition hover:bg-[#F0F2F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:border-white/15 dark:bg-[#2A3942] dark:text-[#E9EDEF] dark:hover:bg-[#32434D]"
            >
              <RotateCcw className="size-3" aria-hidden="true" />
              <span>{t("ai.testChat.rerunLast")}</span>
            </button>
          </div>
        )}

        {/* Inline media/mic error notice */}
        {mediaNotice && recorder.status === "idle" && (
          <div
            data-chat-capture-hide
            role="alert"
            className="mx-2.5 mb-1.5 flex items-center justify-between gap-2 rounded-xl border border-red-300/80 bg-red-50/95 px-3 py-1.5 text-xs text-red-900 shadow-xs dark:border-red-500/35 dark:bg-red-950/80 dark:text-red-100"
          >
            <span className="min-w-0 flex-1 leading-snug">{mediaNotice}</span>
            <button
              type="button"
              onClick={() => setMediaNotice(null)}
              aria-label={t("ai.close")}
              className="inline-flex size-6 shrink-0 items-center justify-center rounded-full hover:bg-black/5 dark:hover:bg-white/10"
            >
              <X className="size-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Hidden file inputs for photos/receipts & audio files */}
        <input
          ref={imageInputRef}
          hidden
          type="file"
          accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
          onChange={(event) => {
            const picked = event.target.files?.[0];
            event.target.value = "";
            if (picked) void stageImageFile(picked);
          }}
        />
        <input
          ref={audioInputRef}
          hidden
          type="file"
          accept="audio/*,.ogg,.opus,.mp3,.m4a,.wav,.webm,.amr"
          onChange={(event) => {
            const picked = event.target.files?.[0];
            event.target.value = "";
            if (picked) void handleAudioFile(picked);
          }}
        />

        {/* Bottom Composer OR Active Voice Recording Drawer */}
        {recorder.status !== "idle" ? (
          <div data-chat-capture-hide>
            <WhatsAppVoiceRecorderDrawer
              status={recorder.status}
              elapsedSec={recorder.elapsedSec}
              levels={recorder.levels}
              error={recorder.error}
              onPause={recorder.pause}
              onResume={recorder.resume}
              onCancel={recorder.cancel}
              onSend={recorder.send}
            />
          </div>
        ) : (
          <div
            ref={composerRegionRef}
            data-chat-capture-hide
            className="px-2 pt-1 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
          >
            {/* Emoji + Quick Prompts Popover */}
            {emojiOpen && (
              <WhatsAppEmojiPicker
                suggestions={suggestions}
                disabled={chat.sending}
                onSelectEmoji={insertEmojiAtCursor}
                onSelectPrompt={(message) => {
                  setEmojiOpen(false);
                  void chat.sendText(message);
                }}
                onClose={() => setEmojiOpen(false)}
              />
            )}

            {/* Staged image preview strip */}
            {stagedImage && (
              <div className="mb-1.5 flex items-center gap-2.5 rounded-2xl bg-white/95 p-2 shadow-[0_1px_2px_rgba(11,20,26,0.1)] dark:bg-[#1F2C34]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={stagedImage.previewUrl}
                  alt={stagedImage.file.name}
                  className="size-12 shrink-0 rounded-lg object-cover ring-1 ring-black/10"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-[#111B21] dark:text-[#E9EDEF]">
                    {stagedImage.file.name}
                  </p>
                  <p className="text-[11px] tabular-nums text-[#667781] dark:text-[#8696A0]">
                    {Math.max(1, Math.round(stagedImage.file.size / 1024))} KB
                  </p>
                </div>
                <button
                  type="button"
                  onClick={clearStagedImage}
                  aria-label={t("ai.testChat.removeImage")}
                  title={t("ai.testChat.removeImage")}
                  className="inline-flex size-8 shrink-0 items-center justify-center rounded-full text-[#54656F] hover:bg-black/5 dark:text-[#D1D7DB] dark:hover:bg-white/10"
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              </div>
            )}

            <form
              ref={formRef}
              onSubmit={handleSubmit}
              className="flex items-end gap-1.5"
            >
              {/* Floating White Pill Input */}
              <div className="flex min-h-[46px] min-w-0 flex-1 items-end gap-1 rounded-[24px] bg-white px-2 py-1 shadow-[0_1px_2px_rgba(11,20,26,0.12)] dark:bg-[#2A3942]">
                {/* Left Emoji & Quick-Prompts Toggle */}
                <button
                  type="button"
                  aria-expanded={emojiOpen}
                  aria-label={t("ai.testChat.emojiPicker")}
                  title={t("ai.testChat.emojiPicker")}
                  onClick={() => setEmojiOpen((open) => !open)}
                  className={cn(
                    "inline-flex size-9 shrink-0 items-center justify-center rounded-full transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    emojiOpen
                      ? "bg-[#E7FCE3] text-[#008069] dark:bg-[#005C4B] dark:text-[#25D366]"
                      : "text-[#54656F] hover:bg-black/5 dark:text-[#8696A0] dark:hover:bg-white/10",
                  )}
                >
                  <Smile className="size-[21px]" aria-hidden="true" />
                </button>

                <label htmlFor={inputId} className="sr-only">
                  {t("ai.testChat.inputLabel")}
                </label>
                <textarea
                  ref={textareaRef}
                  id={inputId}
                  dir="auto"
                  rows={1}
                  maxLength={2000}
                  value={inputText}
                  placeholder={
                    stagedImage ? t("ai.testChat.captionPlaceholder") : t("ai.testChat.inputPlaceholder")
                  }
                  onChange={(event) => setInputText(event.target.value)}
                  onKeyDown={handleKeyDown}
                  onPaste={handlePaste}
                  className="my-auto h-auto min-h-[26px] max-h-[104px] w-full flex-1 resize-none overflow-y-auto bg-transparent py-1.5 text-[15px] leading-[1.35] text-[#111B21] placeholder:text-[#667781] outline-none [field-sizing:content] dark:text-[#E9EDEF] dark:placeholder:text-[#8696A0]"
                />

                {/* Paperclip Attach Menu */}
                <DropdownMenu>
                  <DropdownMenuTrigger
                    disabled={chat.sending}
                    aria-label={t("ai.testChat.attach")}
                    title={t("ai.testChat.attach")}
                    className="inline-flex size-9 shrink-0 items-center justify-center rounded-full text-[#54656F] transition hover:bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-45 dark:text-[#8696A0] dark:hover:bg-white/10"
                  >
                    <Paperclip className="size-[19px] -rotate-45" aria-hidden="true" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent side="top" align="end" className="w-60 rounded-xl p-1.5">
                    <DropdownMenuItem
                      onClick={() => imageInputRef.current?.click()}
                      className="gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium"
                    >
                      <ImagePlus className="size-4 text-[#00A884]" aria-hidden="true" />
                      <span>{t("ai.testChat.attachPhoto")}</span>
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => audioInputRef.current?.click()}
                      className="gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium"
                    >
                      <FileAudio className="size-4 text-[#F97316]" aria-hidden="true" />
                      <span>{t("ai.testChat.attachAudio")}</span>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>

                {/* Camera shortcut (hidden while typing text, matching WhatsApp) */}
                {!inputText.trim() && !stagedImage && (
                  <button
                    type="button"
                    disabled={chat.sending}
                    onClick={() => imageInputRef.current?.click()}
                    aria-label={t("ai.testChat.takePhoto")}
                    title={t("ai.testChat.takePhoto")}
                    className="inline-flex size-9 shrink-0 items-center justify-center rounded-full text-[#54656F] transition hover:bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-45 dark:text-[#8696A0] dark:hover:bg-white/10"
                  >
                    <Camera className="size-[19px]" aria-hidden="true" />
                  </button>
                )}
              </div>

              {/* Circular FAB: Stop / Send / Mic */}
              {chat.sending ? (
                <button
                  type="button"
                  onClick={chat.stop}
                  aria-label={t("ai.testChat.stop")}
                  title={t("ai.testChat.stop")}
                  className="inline-flex size-[46px] shrink-0 items-center justify-center rounded-full bg-[#111B21] text-white shadow-[0_1px_2px_rgba(11,20,26,0.2)] transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring dark:bg-[#E9EDEF] dark:text-[#111B21]"
                >
                  <Square className="size-4 fill-current" aria-hidden="true" />
                </button>
              ) : hasComposerContent ? (
                <button
                  type="submit"
                  aria-label={t("ai.testChat.send")}
                  title={t("ai.testChat.send")}
                  className="inline-flex size-[46px] shrink-0 items-center justify-center rounded-full bg-[#111B21] text-white shadow-[0_1px_2px_rgba(11,20,26,0.2)] transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111B21] dark:bg-[#00A884] dark:text-[#111B21]"
                >
                  <SendHorizontal className="size-[19px]" aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setEmojiOpen(false);
                    setMediaNotice(null);
                    void recorder.start();
                  }}
                  aria-label={t("ai.testChat.recordVoice")}
                  title={t("ai.testChat.recordVoice")}
                  className="inline-flex size-[46px] shrink-0 items-center justify-center rounded-full bg-[#111B21] text-white shadow-[0_1px_2px_rgba(11,20,26,0.2)] transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111B21] dark:bg-[#00A884] dark:text-[#111B21]"
                >
                  <Mic className="size-[20px]" aria-hidden="true" />
                </button>
              )}
            </form>
          </div>
        )}
      </div>
    </div>
  );
});
