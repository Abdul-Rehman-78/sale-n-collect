"use client";

import { memo, useCallback, useEffect, useRef, useState } from "react";
import { Mic, Pause, SendHorizontal, Trash2 } from "lucide-react";
import { useI18n } from "@/components/language-provider";
import { cn } from "@/lib/utils";
import {
  CLIENT_VOICE_MIN_BYTES,
  downsampleWaveform,
  formatMediaDuration,
  pickSupportedRecordingMime,
} from "./test-chat-media-utils";

const MAX_RECORDING_SECONDS = 120;
const VISIBLE_WAVE_BARS = 44;

export type RecordedVoicePayload = {
  blob: Blob;
  mimeType: string;
  durationSec: number;
  waveform: number[];
};

export type RecorderStatus = "idle" | "recording" | "paused";

export function useWhatsAppVoiceRecorder({
  onRecorded,
  onError,
}: {
  onRecorded: (payload: RecordedVoicePayload) => void;
  onError?: (message: string) => void;
}) {
  const { t } = useI18n();
  const [status, setStatus] = useState<RecorderStatus>("idle");
  const [elapsedSec, setElapsedSec] = useState(0);
  const [levels, setLevels] = useState<number[]>([]);
  const [localError, setLocalError] = useState<string | null>(null);

  const statusRef = useRef<RecorderStatus>("idle");
  const generationRef = useRef(0);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const sampleTimerRef = useRef<number | null>(null);
  const clockTimerRef = useRef<number | null>(null);
  const accumulatedMsRef = useRef(0);
  const segmentStartedAtRef = useRef(0);
  const allLevelsRef = useRef<number[]>([]);
  const chosenMimeRef = useRef("");

  const stopTimers = useCallback(() => {
    if (sampleTimerRef.current !== null) {
      window.clearInterval(sampleTimerRef.current);
      sampleTimerRef.current = null;
    }
    if (clockTimerRef.current !== null) {
      window.clearInterval(clockTimerRef.current);
      clockTimerRef.current = null;
    }
  }, []);

  const cleanupMedia = useCallback(() => {
    stopTimers();
    const rec = recorderRef.current;
    recorderRef.current = null;
    if (rec) {
      rec.ondataavailable = null;
      rec.onstop = null;
      rec.onerror = null;
      if (rec.state !== "inactive") {
        try {
          rec.stop();
        } catch {
          /* ignore */
        }
      }
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    analyserRef.current = null;
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  }, [stopTimers]);

  useEffect(() => {
    return () => {
      generationRef.current += 1;
      cleanupMedia();
    };
  }, [cleanupMedia]);

  const currentElapsedMs = useCallback(() => {
    if (statusRef.current === "recording") {
      return accumulatedMsRef.current + Math.max(0, Date.now() - segmentStartedAtRef.current);
    }
    return accumulatedMsRef.current;
  }, []);

  const startSampling = useCallback(
    (generation: number) => {
      stopTimers();
      const analyser = analyserRef.current;
      const data = analyser ? new Uint8Array(analyser.fftSize) : null;

      sampleTimerRef.current = window.setInterval(() => {
        if (generation !== generationRef.current || statusRef.current !== "recording") return;
        let normalized = 0.08;
        if (analyser && data) {
          analyser.getByteTimeDomainData(data);
          let sumSq = 0;
          for (let i = 0; i < data.length; i++) {
            const centered = (data[i]! - 128) / 128;
            sumSq += centered * centered;
          }
          const rms = Math.sqrt(sumSq / data.length);
          normalized = Math.max(0.05, Math.min(1, rms * 4.2));
        }
        allLevelsRef.current.push(normalized);
        setLevels((prev) => {
          const next = [...prev, normalized];
          return next.length > VISIBLE_WAVE_BARS ? next.slice(-VISIBLE_WAVE_BARS) : next;
        });
      }, 85);

      clockTimerRef.current = window.setInterval(() => {
        if (generation !== generationRef.current || statusRef.current !== "recording") return;
        const ms = currentElapsedMs();
        const sec = Math.floor(ms / 1000);
        setElapsedSec(sec);
        if (sec >= MAX_RECORDING_SECONDS) {
          // Auto-pause at max duration to stay safely within upload bounds
          const rec = recorderRef.current;
          if (rec && rec.state === "recording") {
            try {
              rec.pause();
            } catch {
              /* ignore */
            }
          }
          accumulatedMsRef.current = ms;
          statusRef.current = "paused";
          setStatus("paused");
          stopTimers();
        }
      }, 200);
    },
    [currentElapsedMs, stopTimers],
  );

  const start = useCallback(async () => {
    if (statusRef.current !== "idle") return;
    setLocalError(null);

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      const msg = t("ai.testChat.micUnavailable");
      setLocalError(msg);
      onError?.(msg);
      return;
    }

    const generation = ++generationRef.current;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (generation !== generationRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      streamRef.current = stream;
      chunksRef.current = [];
      allLevelsRef.current = [];
      accumulatedMsRef.current = 0;
      setLevels([]);
      setElapsedSec(0);

      const preferredMime = pickSupportedRecordingMime();
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime, audioBitsPerSecond: 32_000 })
        : new MediaRecorder(stream);

      chosenMimeRef.current = recorder.mimeType || preferredMime || "audio/webm";
      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };
      recorderRef.current = recorder;

      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          audioCtxRef.current = ctx;
          void ctx.resume().catch(() => {});
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          ctx.createMediaStreamSource(stream).connect(analyser);
          analyserRef.current = analyser;
        }
      } catch {
        // Recording still works even if analyser fails
      }

      segmentStartedAtRef.current = Date.now();
      statusRef.current = "recording";
      setStatus("recording");
      recorder.start(250);
      startSampling(generation);
    } catch (err) {
      if (generation !== generationRef.current) return;
      cleanupMedia();
      statusRef.current = "idle";
      setStatus("idle");
      const msg =
        err instanceof DOMException && (err.name === "NotAllowedError" || err.name === "SecurityError")
          ? t("ai.testChat.micPermissionDenied")
          : t("ai.testChat.micUnavailable");
      setLocalError(msg);
      onError?.(msg);
    }
  }, [cleanupMedia, onError, startSampling, t]);

  const pause = useCallback(() => {
    if (statusRef.current !== "recording") return;
    accumulatedMsRef.current = currentElapsedMs();
    statusRef.current = "paused";
    setStatus("paused");
    stopTimers();
    const rec = recorderRef.current;
    if (rec && rec.state === "recording") {
      try {
        rec.pause();
      } catch {
        /* ignore */
      }
    }
  }, [currentElapsedMs, stopTimers]);

  const resume = useCallback(() => {
    if (statusRef.current !== "paused") return;
    setLocalError(null);
    const rec = recorderRef.current;
    if (rec && rec.state === "paused") {
      try {
        rec.resume();
      } catch {
        /* ignore */
      }
    }
    segmentStartedAtRef.current = Date.now();
    statusRef.current = "recording";
    setStatus("recording");
    startSampling(generationRef.current);
  }, [startSampling]);

  const cancel = useCallback(() => {
    generationRef.current += 1;
    cleanupMedia();
    chunksRef.current = [];
    allLevelsRef.current = [];
    accumulatedMsRef.current = 0;
    statusRef.current = "idle";
    setStatus("idle");
    setElapsedSec(0);
    setLevels([]);
    setLocalError(null);
  }, [cleanupMedia]);

  const send = useCallback(() => {
    const rec = recorderRef.current;
    if (!rec || statusRef.current === "idle") return;
    const totalMs = currentElapsedMs();
    if (totalMs < 800) {
      setLocalError(t("ai.testChat.recordingTooShort"));
      return;
    }

    const generation = ++generationRef.current;
    const durationSec = Math.max(1, Math.round(totalMs / 1000));
    const capturedLevels = [...allLevelsRef.current];
    const mimeType = chosenMimeRef.current || rec.mimeType || "audio/webm";
    stopTimers();

    rec.onstop = () => {
      const blob = new Blob(chunksRef.current, { type: mimeType });
      chunksRef.current = [];
      allLevelsRef.current = [];
      accumulatedMsRef.current = 0;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      analyserRef.current = null;
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
      recorderRef.current = null;
      statusRef.current = "idle";
      setStatus("idle");
      setElapsedSec(0);
      setLevels([]);
      setLocalError(null);

      if (blob.size < CLIENT_VOICE_MIN_BYTES) {
        const msg = t("ai.testChat.recordingTooShort");
        setLocalError(msg);
        onError?.(msg);
        return;
      }

      onRecorded({
        blob,
        mimeType,
        durationSec,
        waveform: downsampleWaveform(capturedLevels, 32),
      });
    };

    try {
      if (rec.state !== "inactive") {
        rec.stop();
      }
    } catch {
      if (generation === generationRef.current) {
        cancel();
      }
    }
  }, [cancel, currentElapsedMs, onError, onRecorded, stopTimers, t]);

  return {
    status,
    elapsedSec,
    levels,
    error: localError,
    clearError: useCallback(() => setLocalError(null), []),
    start,
    pause,
    resume,
    cancel,
    send,
  };
}

export const WhatsAppVoiceRecorderDrawer = memo(function WhatsAppVoiceRecorderDrawer({
  status,
  elapsedSec,
  levels,
  error,
  onPause,
  onResume,
  onCancel,
  onSend,
}: {
  status: Exclude<RecorderStatus, "idle">;
  elapsedSec: number;
  levels: number[];
  error: string | null;
  onPause: () => void;
  onResume: () => void;
  onCancel: () => void;
  onSend: () => void;
}) {
  const { t } = useI18n();
  const isRecording = status === "recording";

  // Pad left so waveform visibly streams from the right side, matching mobile WhatsApp
  const paddedBars = Array.from({ length: VISIBLE_WAVE_BARS }, (_, idx) => {
    const offset = idx - (VISIBLE_WAVE_BARS - levels.length);
    return offset >= 0 ? levels[offset]! : 0;
  });

  return (
    <div
      role="region"
      aria-label={t("ai.testChat.recordVoice")}
      className="rounded-t-[20px] border-t border-[#E9EDEF] bg-white px-4 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] shadow-[0_-4px_20px_rgba(0,0,0,0.06)] dark:border-white/10 dark:bg-[#1F2C34]"
    >
      {error && (
        <p role="alert" className="mb-2 text-center text-xs font-medium text-[#EA0038] dark:text-red-300">
          {error}
        </p>
      )}

      {/* Timer + Live scrolling waveform */}
      <div className="mb-3 flex items-center gap-3">
        <div className="flex min-w-[54px] items-center gap-1.5" dir="ltr">
          <span
            aria-hidden="true"
            className={cn(
              "size-2 shrink-0 rounded-full",
              isRecording ? "bg-[#EA0038] wa-rec-pulse" : "bg-amber-500",
            )}
          />
          <span className="text-[15px] font-medium tabular-nums text-[#111B21] dark:text-[#E9EDEF]">
            {formatMediaDuration(elapsedSec)}
          </span>
        </div>

        <div
          aria-hidden="true"
          className="flex h-8 flex-1 items-center justify-end gap-[3px] overflow-hidden"
        >
          {paddedBars.map((level, index) => {
            const active = level > 0;
            const heightPx = active ? Math.max(3, Math.round(level * 26)) : 3;
            return (
              <span
                key={index}
                className={cn(
                  "w-[2.5px] shrink-0 rounded-full transition-[height] duration-75",
                  active && level > 0.14
                    ? "bg-[#3B4A54] dark:bg-[#E9EDEF]"
                    : "bg-[#8696A0]/55 dark:bg-[#8696A0]/45",
                )}
                style={{ height: `${heightPx}px` }}
              />
            );
          })}
        </div>
      </div>

      {/* Delete / Pause-Resume / Send row */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onCancel}
          aria-label={t("ai.testChat.discardRecording")}
          title={t("ai.testChat.discardRecording")}
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-[#FCE8EA] text-[#EA0038] transition hover:bg-[#FAD6DA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EA0038] dark:bg-red-500/20 dark:text-red-300 dark:hover:bg-red-500/30"
        >
          <Trash2 className="size-[19px]" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={isRecording ? onPause : onResume}
          className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-[#F0F2F5] px-5 text-[15px] font-medium text-[#111B21] transition hover:bg-[#E4E7EB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:bg-[#2A3942] dark:text-[#E9EDEF] dark:hover:bg-[#32434D]"
        >
          {isRecording ? (
            <>
              <Pause className="size-4 fill-current" aria-hidden="true" />
              <span>{t("ai.testChat.pauseRecording")}</span>
            </>
          ) : (
            <>
              <Mic className="size-4 text-[#EA0038] dark:text-red-300" aria-hidden="true" />
              <span>{t("ai.testChat.resumeRecording")}</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onSend}
          aria-label={t("ai.testChat.sendVoice")}
          title={t("ai.testChat.sendVoice")}
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-[#111B21] text-white transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111B21] dark:bg-[#00A884] dark:text-[#111B21] dark:focus-visible:ring-[#00A884]"
        >
          <SendHorizontal className="size-[19px]" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
});
