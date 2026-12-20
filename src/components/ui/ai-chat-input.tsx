"use client";

import * as React from "react";
import { ArrowUp, ArrowUpRight, AudioLines, Mic, Square } from "lucide-react";
import { cn } from "@/lib/utils";

// The browser speech API is not yet included in TypeScript's DOM definitions.
type RecognitionResult = { isFinal: boolean; 0: { transcript: string } };
type Recognition = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: { results: ArrayLike<RecognitionResult> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  abort: () => void;
};
type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};

export interface PromptInputProps {
  onSubmit?: (value: string) => void;
  placeholder?: string;
  className?: string;
  faqs?: string[];
  defaultValue?: string;
  value?: string;
  onChange?: (value: string) => void;
  pending?: boolean;
  autoFocus?: boolean;
  onRecordingChange?: (recording: boolean) => void;
  active?: boolean;
  remainingQuestions?: number;
  maxLength?: number;
}

export const PromptInput = React.forwardRef<HTMLDivElement, PromptInputProps>(function PromptInput(
  { onSubmit, placeholder = "Ask about your ERP…", className, faqs = [], defaultValue = "", value: controlledValue, onChange, pending = false, autoFocus = false, onRecordingChange, active = true, remainingQuestions, maxLength },
  ref
) {
  const [localValue, setLocalValue] = React.useState(defaultValue);
  const [suggestionsOpen, setSuggestionsOpen] = React.useState(false);
  const [recording, setRecording] = React.useState(false);
  const [voiceError, setVoiceError] = React.useState<string | null>(null);
  const [audioBands, setAudioBands] = React.useState([0, 0, 0, 0, 0, 0, 0]);
  const value = controlledValue ?? localValue;
  const valueRef = React.useRef(value);
  const textarea = React.useRef<HTMLTextAreaElement>(null);
  const recognition = React.useRef<Recognition | null>(null);
  const stream = React.useRef<MediaStream | null>(null);
  const audioContext = React.useRef<AudioContext | null>(null);
  const animationFrame = React.useRef<number | null>(null);
  const recordingGeneration = React.useRef(0);
  const suggestionsId = React.useId();
  const voiceStatusId = React.useId();

  React.useEffect(() => { valueRef.current = value; }, [value]);
  React.useEffect(() => { onRecordingChange?.(recording); }, [recording, onRecordingChange]);
  React.useLayoutEffect(() => {
    const input = textarea.current;
    if (!input) return;
    input.style.height = "0px";
    input.style.height = `${Math.min(132, Math.max(28, input.scrollHeight))}px`;
  }, [value]);
  React.useEffect(() => {
    if (autoFocus && window.matchMedia("(min-width: 768px)").matches) textarea.current?.focus();
  }, [autoFocus]);

  const changeValue = React.useCallback((next: string) => {
    valueRef.current = next;
    if (controlledValue === undefined) setLocalValue(next);
    onChange?.(next);
  }, [controlledValue, onChange]);

  const releaseMicrophone = React.useCallback(() => {
    recordingGeneration.current += 1;
    const active = recognition.current;
    recognition.current = null;
    if (active) {
      active.onresult = null;
      active.onerror = null;
      active.onend = null;
      active.abort();
    }
    if (animationFrame.current !== null) cancelAnimationFrame(animationFrame.current);
    animationFrame.current = null;
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    if (audioContext.current) void audioContext.current.close().catch(() => {});
    audioContext.current = null;
  }, []);

  const stopRecording = React.useCallback(() => {
    releaseMicrophone();
    setRecording(false);
    setAudioBands([0, 0, 0, 0, 0, 0, 0]);
  }, [releaseMicrophone]);

  React.useEffect(() => { if (!active) stopRecording(); }, [active, stopRecording]);

  React.useEffect(() => () => {
    releaseMicrophone();
    onRecordingChange?.(false);
  }, [releaseMicrophone, onRecordingChange]);

  async function startRecording() {
    if (pending) return;
    const speechWindow = window as SpeechWindow;
    const SpeechRecognition = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
    setVoiceError(null);
    setSuggestionsOpen(false);
    if (!SpeechRecognition || !navigator.mediaDevices?.getUserMedia) {
      setVoiceError("Voice input is unavailable in this browser. You can type your question instead.");
      return;
    }
    const generation = ++recordingGeneration.current;
    const baseline = valueRef.current.trim();
    setRecording(true);
    try {
      const microphone = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (generation !== recordingGeneration.current) {
        microphone.getTracks().forEach((track) => track.stop());
        return;
      }
      stream.current = microphone;
      const speech = new SpeechRecognition();
      speech.continuous = true;
      speech.interimResults = true;
      speech.lang = navigator.language || "en-PK";
      speech.onresult = (event) => {
        if (generation !== recordingGeneration.current) return;
        const transcript = Array.from(event.results).map((result) => result[0].transcript).join(" ").trim();
        changeValue([baseline, transcript].filter(Boolean).join(" "));
      };
      speech.onerror = (event) => {
        if (generation !== recordingGeneration.current) return;
        setVoiceError(event.error === "not-allowed" || event.error === "service-not-allowed"
          ? "Microphone permission was denied. Allow access in your browser, or type your question."
          : event.error === "no-speech"
            ? "No speech was detected. Try again, or type your question."
            : "Voice input stopped. Your text is saved; you can edit it or try again.");
        stopRecording();
      };
      speech.onend = () => { if (generation === recordingGeneration.current) stopRecording(); };
      recognition.current = speech;
      speech.start();

      // The waveform follows the microphone, never a simulated signal.
      try {
        const audio = new AudioContext();
        audioContext.current = audio;
        void audio.resume().catch(() => {});
        const analyser = audio.createAnalyser();
        analyser.fftSize = 64;
        audio.createMediaStreamSource(microphone).connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);
        const draw = () => {
          if (generation !== recordingGeneration.current) return;
          analyser.getByteFrequencyData(data);
          setAudioBands(Array.from({ length: 7 }, (_, index) => data[index * 4] / 255));
          animationFrame.current = requestAnimationFrame(draw);
        };
        draw();
      } catch {
        // Transcription still works when a browser cannot provide audio analysis.
      }
    } catch (error) {
      if (generation !== recordingGeneration.current) return;
      setVoiceError(error instanceof DOMException && (error.name === "NotAllowedError" || error.name === "SecurityError")
        ? "Microphone permission was denied. Allow access in your browser, or type your question."
        : "Your microphone could not be started. Check your device, or type your question.");
      stopRecording();
    }
  }

  function submit(text = valueRef.current) {
    if (!text.trim() || pending || recording) return;
    setSuggestionsOpen(false);
    setVoiceError(null);
    onSubmit?.(text.trim());
    if (controlledValue === undefined) changeValue("");
  }

  const visibleSuggestions = faqs.filter(Boolean).slice(0, 3);
  const showSuggestions = suggestionsOpen && !value.trim() && !recording && !pending && visibleSuggestions.length > 0;

  return (
    <div ref={ref} className={cn("jadeedx-prompt", className)} onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setSuggestionsOpen(false);
    }}>
      {showSuggestions && (
        <div id={suggestionsId} className="jadeedx-prompt-suggestions" aria-label="Suggested questions">
          <span className="jadeedx-eyebrow">Try asking</span>
          {visibleSuggestions.map((faq) => (
            <button type="button" key={faq} onMouseDown={(event) => event.preventDefault()} onClick={() => submit(faq)}>
              <span>{faq}</span><ArrowUpRight size={15} aria-hidden />
            </button>
          ))}
        </div>
      )}
      <div className={cn("jadeedx-prompt-field", recording && "is-listening")}>
        <textarea
          ref={textarea}
          rows={1}
          value={value}
          maxLength={maxLength}
          aria-label="Ask Amekit Sales and Collect Assistant"
          aria-describedby={voiceError || recording ? voiceStatusId : undefined}
          aria-controls={showSuggestions ? suggestionsId : undefined}
          placeholder={placeholder}
          onFocus={() => setSuggestionsOpen(true)}
          onClick={() => setSuggestionsOpen(true)}
          onChange={(event) => {
            if (recording) stopRecording();
            changeValue(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || event.keyCode === 229) return;
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              submit();
            }
            if (event.key === "Escape" && (showSuggestions || recording)) {
              event.stopPropagation();
              setSuggestionsOpen(false);
              if (recording) stopRecording();
            }
          }}
        />
        <div className="jadeedx-prompt-tools">
          <div className="jadeedx-prompt-meta">
            <span className="jadeedx-prompt-hint">Answers from your company data</span>
            {maxLength && value.length >= Math.floor(maxLength * 0.8) && (
              <span className={cn("jadeedx-prompt-count", value.length >= maxLength && "is-limit")} aria-live="polite">
                {value.length}/{maxLength}
              </span>
            )}
            {typeof remainingQuestions === "number" && <span className="jadeedx-usage" aria-live="polite">{remainingQuestions} left today</span>}
          </div>
          <button type="button" className={cn("jadeedx-icon-button jadeedx-mic-button", recording && "is-active")}
            disabled={pending && !recording} aria-label={recording ? "Stop voice input" : "Use voice input"} aria-pressed={recording}
            title={recording ? "Stop voice input" : "Use voice input"}
            onClick={() => recording ? stopRecording() : void startRecording()}>
            {recording ? <Square size={15} fill="currentColor" /> : <Mic size={18} />}
          </button>
          <button type="button" className="jadeedx-send-button" disabled={!value.trim() || pending || recording}
            aria-label="Send question" title="Send question" onClick={() => submit()}>
            <ArrowUp size={19} strokeWidth={2} aria-hidden />
          </button>
        </div>
      </div>
      {recording && (
        <div className="jadeedx-voice-status" id={voiceStatusId} role="status">
          <AudioLines size={14} aria-hidden /> Listening…
          <span className="jadeedx-waveform" aria-hidden>{audioBands.map((band, index) => <i key={index} style={{ height: `${4 + band * 17}px` }} />)}</span>
          <span className="jadeedx-voice-edit-hint">Type to edit</span>
        </div>
      )}
      {voiceError && <p className="jadeedx-voice-error" id={voiceStatusId} role="alert">{voiceError}</p>}
    </div>
  );
});
