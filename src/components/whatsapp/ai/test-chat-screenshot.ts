"use client";

export const MAX_CHAT_SCREENSHOT_HEIGHT = 15_000;
export const MAX_CHAT_SCREENSHOT_AREA = 16_000_000;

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

/**
 * Builds a clean filename for an exported AI sandbox test chat long screenshot.
 * Example: `test-chat_m-aslam-bhatti_ali-hassan_2026-11-21_1635.png`.
 */
export function buildTestChatScreenshotFileName({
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
  return `${prefix}_${stamp}.png`;
}

/**
 * Computes a capture pixel scale within browser canvas height and total pixel budgets
 * so very long test chats never overflow WebKit/Chromium canvas limits.
 */
export function computeSafeCaptureScale(
  width: number,
  height: number,
  preferredScale = 2,
): number {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return 1;
  }
  const base = Number.isFinite(preferredScale) ? Math.min(2, Math.max(1, preferredScale)) : 2;
  const maxByHeight = MAX_CHAT_SCREENSHOT_HEIGHT / height;
  const maxByArea = Math.sqrt(MAX_CHAT_SCREENSHOT_AREA / (width * height));
  const raw = Math.min(base, maxByHeight, maxByArea);
  return Math.max(0.5, Math.floor(raw * 100) / 100);
}

async function waitForClonedImages(root: HTMLElement, timeoutMs = 2500): Promise<void> {
  const imgs = Array.from(root.querySelectorAll("img"));
  if (imgs.length === 0) return;

  const waitAll = Promise.all(
    imgs.map(
      (img) =>
        new Promise<void>((resolve) => {
          if (img.complete) {
            if (typeof img.decode === "function") {
              img.decode().then(resolve, resolve);
            } else {
              resolve();
            }
            return;
          }
          const finish = () => resolve();
          img.addEventListener("load", finish, { once: true });
          img.addEventListener("error", finish, { once: true });
        }),
    ),
  );

  await Promise.race([
    waitAll,
    new Promise<void>((resolve) => {
      window.setTimeout(resolve, timeoutMs);
    }),
  ]);
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    window.requestAnimationFrame(() => resolve());
  });
}

function triggerPngDownload(blob: Blob, fileName: string): void {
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
 * Captures the complete unclipped scroll height of the AI Test Chat card off-screen
 * (without causing live UI jump/flicker) and downloads it as a crisp PNG.
 */
export async function captureTestChatLongScreenshot(
  rootEl: HTMLElement,
  options?: { companyName?: string; customerName?: string },
): Promise<string> {
  const { domToCanvas } = await import("modern-screenshot");
  const width = Math.round(rootEl.getBoundingClientRect().width) || 400;
  const isDark = document.documentElement.classList.contains("dark");
  const direction = getComputedStyle(rootEl).direction || "ltr";

  const host = document.createElement("div");
  host.dir = direction;
  host.style.position = "fixed";
  host.style.left = "-100000px";
  host.style.top = "0";
  host.style.pointerEvents = "none";
  host.style.zIndex = "-1";
  host.style.width = `${width}px`;

  const clone = rootEl.cloneNode(true) as HTMLElement;
  host.appendChild(clone);
  document.body.appendChild(host);

  try {
    // Remove interactive chrome, hidden file inputs, <dialog>, and <audio> elements
    for (const el of clone.querySelectorAll("[data-chat-capture-hide], dialog, audio, input[type='file']")) {
      el.remove();
    }

    // Expand root & scroll containers so the full conversation history renders unclipped
    clone.style.setProperty("width", `${width}px`, "important");
    clone.style.setProperty("height", "auto", "important");
    clone.style.setProperty("min-height", "0", "important");
    clone.style.setProperty("max-height", "none", "important");
    clone.style.setProperty("overflow", "visible", "important");
    clone.style.setProperty("border-radius", "0", "important");
    clone.style.setProperty("box-shadow", "none", "important");
    clone.style.setProperty("border", "none", "important");

    const strip = clone.querySelector("[data-chat-capture-strip]");
    if (strip instanceof HTMLElement) {
      strip.style.setProperty("flex-wrap", "wrap", "important");
      strip.style.setProperty("overflow", "visible", "important");
    }

    const canvasWrap = clone.querySelector("[data-chat-capture-canvas]");
    if (canvasWrap instanceof HTMLElement) {
      canvasWrap.style.setProperty("height", "auto", "important");
      canvasWrap.style.setProperty("min-height", "0", "important");
      canvasWrap.style.setProperty("max-height", "none", "important");
      canvasWrap.style.setProperty("flex", "none", "important");
      canvasWrap.style.setProperty("overflow", "visible", "important");
      canvasWrap.style.setProperty("padding-bottom", "12px", "important");
    }

    const scrollWrap = clone.querySelector("[data-chat-capture-scroll]");
    if (scrollWrap instanceof HTMLElement) {
      scrollWrap.style.setProperty("height", "auto", "important");
      scrollWrap.style.setProperty("min-height", "0", "important");
      scrollWrap.style.setProperty("max-height", "none", "important");
      scrollWrap.style.setProperty("flex", "none", "important");
      scrollWrap.style.setProperty("overflow", "visible", "important");
    }

    await waitForClonedImages(clone);
    await nextFrame();
    await nextFrame();

    const fullHeight = Math.max(1, Math.ceil(clone.scrollHeight));
    const preferredScale = Math.min(2, window.devicePixelRatio || 2);
    const scale = computeSafeCaptureScale(width, fullHeight, preferredScale);

    const rendered = await domToCanvas(clone, {
      width,
      height: fullHeight,
      scale,
      backgroundColor: isDark ? "#0b141a" : "#efeae2",
      maximumCanvasSize: 16_384,
    });

    if (rendered.width === 0 || rendered.height === 0) {
      throw new Error("Could not render chat screenshot canvas");
    }

    const blob = await new Promise<Blob>((resolve, reject) => {
      rendered.toBlob((out) => {
        if (out) resolve(out);
        else reject(new Error("Could not encode chat screenshot PNG"));
      }, "image/png");
    });

    const fileName = buildTestChatScreenshotFileName(options);
    triggerPngDownload(blob, fileName);
    return fileName;
  } finally {
    host.remove();
  }
}
