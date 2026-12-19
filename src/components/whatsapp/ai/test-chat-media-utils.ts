export const CLIENT_VOICE_MIN_BYTES = 1_024;
export const CLIENT_VISION_MIN_BYTES = 5 * 1024;
export const CLIENT_MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

const IMAGE_MIME_BY_EXT: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

const AUDIO_EXTENSIONS = new Set([
  "ogg",
  "opus",
  "webm",
  "mp3",
  "mpeg",
  "mp4",
  "m4a",
  "aac",
  "wav",
  "amr",
]);

const RECORDING_MIME_CANDIDATES = [
  "audio/ogg;codecs=opus",
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4",
] as const;

export function pickSupportedRecordingMime(): string {
  if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") {
    return "";
  }
  for (const candidate of RECORDING_MIME_CANDIDATES) {
    if (MediaRecorder.isTypeSupported(candidate)) return candidate;
  }
  return "";
}

export function extensionForMime(mime: string): string {
  const lower = mime.toLowerCase();
  if (lower.includes("ogg") || lower.includes("opus")) return "ogg";
  if (lower.includes("webm")) return "webm";
  if (lower.includes("mp4") || lower.includes("m4a") || lower.includes("aac")) return "m4a";
  if (lower.includes("mpeg") || lower.includes("mp3")) return "mp3";
  if (lower.includes("wav")) return "wav";
  if (lower.includes("amr")) return "amr";
  if (lower.includes("png")) return "png";
  if (lower.includes("webp")) return "webp";
  if (lower.includes("jpeg") || lower.includes("jpg")) return "jpg";
  return "bin";
}

function resolveImageMime(file: File): string | null {
  const clean = (file.type.split(";")[0] ?? "").trim().toLowerCase();
  if (clean === "image/jpeg" || clean === "image/jpg") return "image/jpeg";
  if (clean === "image/png" || clean === "image/webp") return clean;
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  return IMAGE_MIME_BY_EXT[ext] ?? null;
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not read image."));
    img.src = src;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), type, quality));
}

/**
 * Validates an image file (JPG, PNG, WebP) and downscales high-resolution screenshots
 * on the client when needed so requests stay cleanly under serverless payload limits.
 */
export async function prepareTestImageFile(
  file: File,
): Promise<{ file: File; mimeType: string; error?: undefined } | { file?: undefined; mimeType?: undefined; error: string }> {
  const mime = resolveImageMime(file);
  if (!mime) {
    return { error: "Use a JPG, PNG, or WebP image." };
  }
  if (file.size < CLIENT_VISION_MIN_BYTES) {
    return { error: "Image is too small or unreadable (minimum 5 KB)." };
  }
  if (file.size <= 3.5 * 1024 * 1024) {
    return { file, mimeType: mime };
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadHtmlImage(objectUrl);
    const maxEdge = 1800;
    const scale = Math.min(1, maxEdge / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(1, Math.round((img.naturalWidth || 1200) * scale));
    const height = Math.max(1, Math.round((img.naturalHeight || 1200) * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return file.size <= CLIENT_MAX_UPLOAD_BYTES
        ? { file, mimeType: mime }
        : { error: "Image is over 4 MB and could not be resized." };
    }
    ctx.drawImage(img, 0, 0, width, height);

    let compressed = await canvasToBlob(canvas, "image/jpeg", 0.86);
    if (compressed && compressed.size > 3.8 * 1024 * 1024) {
      compressed = await canvasToBlob(canvas, "image/jpeg", 0.72);
    }
    if (!compressed || compressed.size > CLIENT_MAX_UPLOAD_BYTES) {
      return { error: "Image is still over 4 MB after resizing. Try a smaller screenshot." };
    }
    const baseName = file.name.replace(/\.[^.]+$/, "") || "receipt";
    const resizedFile = new File([compressed], `${baseName}.jpg`, { type: "image/jpeg" });
    return { file: resizedFile, mimeType: "image/jpeg" };
  } catch {
    return file.size <= CLIENT_MAX_UPLOAD_BYTES
      ? { file, mimeType: mime }
      : { error: "Could not prepare this image. Try a JPG or PNG under 4 MB." };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function validateTestAudioFile(file: File): string | null {
  const mime = (file.type.split(";")[0] ?? "").trim().toLowerCase();
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  const isAudioMime = mime.startsWith("audio/") || mime === "video/ogg" || mime === "video/webm";
  if (!isAudioMime && !AUDIO_EXTENSIONS.has(ext)) {
    return "Use an OGG, MP3, M4A, WAV, or WebM voice file.";
  }
  if (file.size < CLIENT_VOICE_MIN_BYTES) {
    return "Voice note is too short (minimum 1 KB).";
  }
  if (file.size > CLIENT_MAX_UPLOAD_BYTES) {
    return "Voice note is over 4 MB. Try a shorter clip.";
  }
  return null;
}

const FALLBACK_WAVEFORM = [
  0.22, 0.35, 0.48, 0.28, 0.62, 0.78, 0.44, 0.3, 0.56, 0.88, 0.64, 0.38, 0.25, 0.52, 0.74, 0.92,
  0.66, 0.4, 0.32, 0.58, 0.82, 0.62, 0.46, 0.28, 0.5, 0.7, 0.48, 0.34, 0.54, 0.42, 0.28, 0.2,
];

export function downsampleWaveform(samples: number[], bars = 32): number[] {
  if (!samples.length) return FALLBACK_WAVEFORM.slice(0, bars);
  const out: number[] = [];
  for (let i = 0; i < bars; i++) {
    const start = Math.floor((i * samples.length) / bars);
    const end = Math.max(start + 1, Math.floor(((i + 1) * samples.length) / bars));
    let peak = 0;
    for (let j = start; j < end && j < samples.length; j++) {
      if (samples[j]! > peak) peak = samples[j]!;
    }
    out.push(Math.max(0.14, Math.min(1, peak)));
  }
  return out;
}

export async function extractAudioWaveform(
  blob: Blob,
  bars = 32,
): Promise<{ waveform: number[]; durationSec: number }> {
  const AudioCtx =
    typeof window !== "undefined"
      ? window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      : undefined;
  if (!AudioCtx) {
    return { waveform: FALLBACK_WAVEFORM.slice(0, bars), durationSec: 0 };
  }
  let ctx: AudioContext | null = null;
  try {
    ctx = new AudioCtx();
    const arrayBuffer = await blob.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    const channel = decoded.getChannelData(0);
    const blockSize = Math.max(1, Math.floor(channel.length / bars));
    const peaks: number[] = [];
    let maxPeak = 0.01;
    for (let i = 0; i < bars; i++) {
      const start = i * blockSize;
      const end = Math.min(channel.length, start + blockSize);
      let sum = 0;
      for (let j = start; j < end; j++) {
        const v = Math.abs(channel[j]!);
        if (v > sum) sum = v;
      }
      if (sum > maxPeak) maxPeak = sum;
      peaks.push(sum);
    }
    const normalized = peaks.map((p) => Math.max(0.14, Math.min(1, p / maxPeak)));
    return {
      waveform: normalized,
      durationSec: Number.isFinite(decoded.duration) ? decoded.duration : 0,
    };
  } catch {
    return { waveform: FALLBACK_WAVEFORM.slice(0, bars), durationSec: 0 };
  } finally {
    if (ctx) void ctx.close().catch(() => {});
  }
}

export function formatMediaDuration(seconds: number | null | undefined): string {
  const safe = Number.isFinite(seconds) && (seconds ?? 0) > 0 ? Math.floor(seconds!) : 0;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

const waTimeFormatter = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

export function formatWhatsAppTime(timestamp: number): string {
  return waTimeFormatter.format(new Date(timestamp)).toLowerCase();
}
