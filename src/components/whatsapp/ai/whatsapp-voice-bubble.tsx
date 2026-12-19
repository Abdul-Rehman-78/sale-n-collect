"use client";

import { memo, useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { CheckCheck, ChevronDown, Mic, Pause, Play } from "lucide-react";
import { useI18n } from "@/components/language-provider";
import { WhatsAppContactAvatar } from "@/components/whatsapp/inbox/contact-avatar";
import { cn } from "@/lib/utils";
import type { TestChatVoiceMeta } from "@/lib/whatsapp/ai/test-chat-suggestions";
import { formatMediaDuration, formatWhatsAppTime } from "./test-chat-media-utils";

const PLAYBACK_RATES = [1, 1.5, 2] as const;

let activeAudioElement: HTMLAudioElement | null = null;
function claimActiveAudio(audio: HTMLAudioElement) {
  if (activeAudioElement && activeAudioElement !== audio && !activeAudioElement.paused) {
    activeAudioElement.pause();
  }
  activeAudioElement = audio;
}

const DEFAULT_BARS = [
  0.25, 0.42, 0.3, 0.56, 0.78, 0.48, 0.32, 0.64, 0.9, 0.72, 0.4, 0.24, 0.54, 0.82, 0.66, 0.38,
  0.28, 0.6, 0.86, 0.52, 0.36, 0.46, 0.74, 0.58, 0.34, 0.26, 0.62, 0.48, 0.36, 0.42, 0.28, 0.22,
];

export const WhatsAppVoiceBubble = memo(function WhatsAppVoiceBubble({
  mediaUrl,
  durationSec,
  waveform,
  voiceMeta,
  createdAt,
  showTail = true,
  avatarSeed,
  avatarLabel,
}: {
  mediaUrl?: string;
  durationSec?: number;
  waveform?: number[];
  voiceMeta?: TestChatVoiceMeta;
  createdAt: number;
  showTail?: boolean;
  avatarSeed?: string;
  avatarLabel?: string;
}) {
  const { t } = useI18n();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [resolvedDuration, setResolvedDuration] = useState(durationSec ?? 0);
  const [rateIndex, setRateIndex] = useState(0);

  const bars = waveform?.length ? waveform : DEFAULT_BARS;
  const effectiveDuration = resolvedDuration > 0 ? resolvedDuration : durationSec ?? 0;
  const progress = effectiveDuration > 0 ? Math.min(1, Math.max(0, currentTime / effectiveDuration)) : 0;
  const rate = PLAYBACK_RATES[rateIndex] ?? 1;

  useEffect(() => {
    if (durationSec && durationSec > 0 && resolvedDuration === 0) {
      setResolvedDuration(durationSec);
    }
  }, [durationSec, resolvedDuration]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.playbackRate = rate;
  }, [rate]);

  useEffect(() => {
    const audio = audioRef.current;
    return () => {
      if (audio && activeAudioElement === audio) {
        activeAudioElement = null;
      }
    };
  }, []);

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !mediaUrl) return;
    if (audio.paused) {
      claimActiveAudio(audio);
      audio.playbackRate = PLAYBACK_RATES[rateIndex] ?? 1;
      void audio.play().catch(() => setPlaying(false));
    } else {
      audio.pause();
    }
  }, [mediaUrl, rateIndex]);

  const seekToRatio = useCallback(
    (ratio: number) => {
      const audio = audioRef.current;
      const clamped = Math.min(1, Math.max(0, ratio));
      const targetDuration =
        audio && Number.isFinite(audio.duration) && audio.duration > 0
          ? audio.duration
          : effectiveDuration;
      if (!targetDuration) return;
      const nextTime = clamped * targetDuration;
      if (audio) audio.currentTime = nextTime;
      setCurrentTime(nextTime);
    },
    [effectiveDuration],
  );

  const handleScrub = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      const rect = trackRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0) return;
      const ratio = (event.clientX - rect.left) / rect.width;
      seekToRatio(ratio);
    },
    [seekToRatio],
  );

  const handleSliderKey = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      if (event.key === "ArrowRight") {
        event.preventDefault();
        seekToRatio(progress + 0.05);
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        seekToRatio(progress - 0.05);
      }
    },
    [progress, seekToRatio],
  );

  const cycleRate = useCallback(() => {
    setRateIndex((prev) => (prev + 1) % PLAYBACK_RATES.length);
  }, []);

  const playedBars = Math.round(progress * bars.length);
  const timeText = formatWhatsAppTime(createdAt);
  const displayDuration = playing || currentTime > 0 ? formatMediaDuration(currentTime) : formatMediaDuration(effectiveDuration);

  return (
    <div
      className={cn(
        "relative w-[min(86%,300px)] self-end rounded-[12px] bg-[#D9FDD3] px-2.5 pt-2 pb-1.5 text-[#111B21] shadow-[0_1px_1px_rgba(11,20,26,0.12)] dark:bg-[#005C4B] dark:text-[#E9EDEF]",
        showTail && "rounded-se-none",
      )}
    >
      {showTail && (
        <svg
          aria-hidden="true"
          viewBox="0 0 8 13"
          className="pointer-events-none absolute -end-[7px] top-0 h-[13px] w-[8px] text-[#D9FDD3] rtl:-scale-x-100 dark:text-[#005C4B]"
        >
          <path fill="currentColor" d="M0 0h6.467c1.191 0 1.753 1.469.879 2.275L0 11.5V0Z" />
        </svg>
      )}

      {mediaUrl && (
        <audio
          ref={audioRef}
          src={mediaUrl}
          preload="metadata"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => {
            setPlaying(false);
            setCurrentTime(0);
          }}
          onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
          onLoadedMetadata={(event) => {
            const d = event.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) setResolvedDuration(d);
          }}
        />
      )}

      {/* Main voice player row */}
      <div className="flex items-center gap-2">
        {/* Avatar or Speed toggle while playing */}
        <div className="relative shrink-0">
          {playing ? (
            <button
              type="button"
              onClick={cycleRate}
              aria-label={t("ai.testChat.playbackSpeed")}
              title={t("ai.testChat.playbackSpeed")}
              className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#1D3B2E]/12 text-xs font-bold tabular-nums text-[#1D3B2E] transition hover:bg-[#1D3B2E]/20 dark:bg-white/15 dark:text-white"
            >
              {rate}×
            </button>
          ) : (
            <div className="relative size-10">
              <WhatsAppContactAvatar
                seed={avatarSeed || "generic-sandbox-visitor"}
                label={avatarLabel || t("ai.testChat.genericShort")}
                size={40}
                className="size-10 ring-1 ring-black/10 dark:ring-white/15"
              />
              <span className="absolute -end-0.5 -bottom-0.5 grid size-4 place-items-center rounded-full bg-[#D9FDD3] text-[#00A884] shadow-[0_0_0_1.5px_#D9FDD3] dark:bg-[#005C4B] dark:text-[#25D366] dark:shadow-[0_0_0_1.5px_#005C4B]">
                <Mic className="size-2.5 stroke-[2.5]" aria-hidden="true" />
              </span>
            </div>
          )}
        </div>

        {/* Play / Pause button */}
        <button
          type="button"
          disabled={!mediaUrl}
          onClick={togglePlay}
          aria-label={playing ? t("ai.testChat.pauseVoice") : t("ai.testChat.playVoice")}
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-full text-[#54656F] transition hover:bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00A884] disabled:opacity-40 dark:text-[#D1D7DB] dark:hover:bg-white/10"
        >
          {playing ? (
            <Pause className="size-[19px] fill-current" aria-hidden="true" />
          ) : (
            <Play className="ms-0.5 size-[19px] fill-current" aria-hidden="true" />
          )}
        </button>

        {/* Interactive Waveform + Duration/Timestamp */}
        <div className="min-w-0 flex-1">
          <div
            ref={trackRef}
            role="slider"
            tabIndex={0}
            aria-label={t("ai.testChat.playVoice")}
            aria-valuemin={0}
            aria-valuemax={Math.max(1, Math.round(effectiveDuration))}
            aria-valuenow={Math.round(currentTime)}
            onPointerDown={handleScrub}
            onKeyDown={handleSliderKey}
            dir="ltr"
            className="relative flex h-7 cursor-pointer items-center gap-[2px] select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00A884] focus-visible:rounded"
          >
            {/* Scrubber dot */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 z-10 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#54656F] shadow-xs transition-[left] duration-75 dark:bg-[#00A884]"
              style={{ left: `${Math.min(98, Math.max(2, progress * 100))}%` }}
            />
            {bars.map((amp, index) => {
              const heightPx = Math.max(3, Math.round(amp * 22));
              const played = index < playedBars;
              return (
                <span
                  key={index}
                  aria-hidden="true"
                  className={cn(
                    "min-w-[2px] flex-1 rounded-full transition-colors",
                    played
                      ? "bg-[#54656F] dark:bg-[#00A884]"
                      : "bg-[#9BB899] dark:bg-[#497B70]",
                  )}
                  style={{ height: `${heightPx}px` }}
                />
              );
            })}
          </div>

          <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-[#667781] dark:text-[#A6C5BE]">
            <span dir="ltr" className="tabular-nums">
              {displayDuration}
            </span>
            <span dir="ltr" className="inline-flex items-center gap-1 tabular-nums">
              <span>{timeText}</span>
              <CheckCheck className="size-3.5 text-[#53BDEB]" aria-hidden="true" />
            </span>
          </div>
        </div>
      </div>

      {/* Transcript / Status footer (hydrated after backend STT) */}
      {voiceMeta && (
        <div className="mt-1.5 border-t border-black/10 pt-1.5 text-xs dark:border-white/10">
          {voiceMeta.status === "transcribed" && voiceMeta.transcript ? (
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-semibold text-[#274B3F] dark:text-emerald-200">
                <Mic className="size-3 shrink-0" aria-hidden="true" />
                <span>{t("ai.testChat.voiceTranscript")}</span>
                {voiceMeta.preferredReplyLanguage === "ur" && (
                  <span className="ms-auto rounded-full bg-black/8 px-1.5 py-0.5 text-[10px] font-medium dark:bg-white/12">
                    {t("ai.testChat.urduToRomanReply")}
                  </span>
                )}
              </div>
              <p dir="auto" className="text-[12.5px] leading-snug break-words text-[#111B21]/90 dark:text-[#E9EDEF]/95">
                “{voiceMeta.transcript}”
              </p>
              {voiceMeta.rawTranscript && voiceMeta.rawTranscript !== voiceMeta.transcript && (
                <details className="group pt-0.5">
                  <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-[10.5px] font-medium text-[#54656F] dark:text-[#A6C5BE] [&::-webkit-details-marker]:hidden">
                    <span>{t("ai.testChat.originalUrdu")}</span>
                    <ChevronDown className="size-3 transition-transform group-open:rotate-180" aria-hidden="true" />
                  </summary>
                  <p dir="rtl" className="mt-1 rounded-lg bg-black/5 px-2 py-1 text-xs leading-relaxed dark:bg-black/20">
                    {voiceMeta.rawTranscript}
                  </p>
                </details>
              )}
            </div>
          ) : voiceMeta.status === "disabled" ? (
            <p className="text-[11px] text-[#54656F] dark:text-[#A6C5BE]">
              {t("ai.testChat.voiceDisabledNote")}
            </p>
          ) : (
            <p className="text-[11px] text-[#54656F] dark:text-[#A6C5BE]">
              {t("ai.testChat.voiceFailedNote")}
              {voiceMeta.errorReason ? ` (${voiceMeta.errorReason.replace(/_/g, " ")})` : ""}
            </p>
          )}
        </div>
      )}
    </div>
  );
});
