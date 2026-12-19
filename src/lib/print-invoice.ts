"use client";

import { buildInvoicePrintFrameHtml } from "@/lib/invoice-print-frame";

// The frame must have real A4 dimensions. A 0x0 iframe lays the invoice out at zero width,
// so the printed output does not match the on-screen view. It is kept off-screen instead.
const HIDDEN_PRINT_IFRAME_STYLE: Partial<CSSStyleDeclaration> = {
  position: "fixed",
  left: "-10000px",
  top: "0",
  width: "794px",
  height: "1123px",
  border: "0",
  opacity: "0",
  pointerEvents: "none",
};

// A logo or font that never answers must not keep the print dialog from opening: the invoice prints without it.
const FRAME_ASSET_TIMEOUT_MS = 4000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | void> {
  return new Promise((resolve) => {
    const timer = window.setTimeout(resolve, ms);
    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      () => {
        window.clearTimeout(timer);
        resolve();
      },
    );
  });
}

function waitForFrameImages(frameDoc: Document): Promise<void> {
  const images = Array.from(frameDoc.querySelectorAll("img"));
  if (!images.length) return Promise.resolve();

  return new Promise((resolve) => {
    let ready = 0;
    const timer = window.setTimeout(resolve, FRAME_ASSET_TIMEOUT_MS);
    const onImageReady = () => {
      ready += 1;
      if (ready >= images.length) {
        window.clearTimeout(timer);
        resolve();
      }
    };

    images.forEach((img) => {
      if (img.complete) onImageReady();
      else {
        img.addEventListener("load", onImageReady, { once: true });
        img.addEventListener("error", onImageReady, { once: true });
      }
    });
  });
}

/** Same hidden iframe + print shell as the Print button — source lives in `styleSourceDoc`. */
export async function withInvoicePrintFrame(
  styleSourceDoc: Document,
  run: (frameDoc: Document, frameWin: Window) => void | Promise<void>
): Promise<void> {
  const source = styleSourceDoc.querySelector<HTMLElement>("[data-invoice-print]");
  if (!source) {
    throw new Error("Invoice print layout not found");
  }

  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  Object.assign(iframe.style, HIDDEN_PRINT_IFRAME_STYLE);
  document.body.appendChild(iframe);

  const frameDoc = iframe.contentDocument;
  const frameWin = iframe.contentWindow;
  if (!frameDoc || !frameWin) {
    iframe.remove();
    throw new Error("Could not open print frame");
  }

  frameDoc.open();
  frameDoc.write(buildInvoicePrintFrameHtml(source.outerHTML, styleSourceDoc));
  frameDoc.close();

  await waitForFrameImages(frameDoc);
  if (frameDoc.fonts?.ready) await withTimeout(frameDoc.fonts.ready, FRAME_ASSET_TIMEOUT_MS);

  try {
    await run(frameDoc, frameWin);
  } finally {
    iframe.remove();
  }
}

/** Print invoice markup in a blank iframe so the browser header/footer omit the page URL. */
export function printInvoiceDocument(onAfterPrint?: () => void) {
  const source = document.querySelector<HTMLElement>("[data-invoice-print]");
  if (!source) {
    console.error("[print] Invoice print layout not found on this page");
    onAfterPrint?.();
    return;
  }

  void withInvoicePrintFrame(document, (_frameDoc, frameWin) =>
    new Promise<void>((resolve) => {
      const cleanup = () => {
        frameWin.removeEventListener("afterprint", cleanup);
        onAfterPrint?.();
        resolve();
      };
      frameWin.addEventListener("afterprint", cleanup);
      frameWin.focus();
      frameWin.print();
    })
  ).catch((err) => {
    // Do not fall back to window.print(): that prints the whole app page with a different
    // layout and the browser's URL/date header and footer.
    console.error("[print] Invoice print frame failed:", err);
    onAfterPrint?.();
  });
}
