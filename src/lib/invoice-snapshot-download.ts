"use client";

import { buildInvoiceSnapshotFileNames } from "@/lib/invoice-snapshot-files";
import { documentInvoicePdfApiHrefFromPrintHref } from "@/lib/document-routes";

function withLightDocumentTheme<T>(fn: () => Promise<T>): Promise<T> {
  const root = document.documentElement;
  const hadDark = root.classList.contains("dark");
  root.classList.remove("dark");
  root.style.colorScheme = "light";
  return fn().finally(() => {
    if (hadDark) root.classList.add("dark");
    root.style.colorScheme = hadDark ? "dark" : "light";
  });
}

async function canvasFromElement(
  el: HTMLElement,
  domToCanvas: typeof import("modern-screenshot").domToCanvas,
  scale = 2,
): Promise<HTMLCanvasElement> {
  // Freeze the measured layout in the clone. Container queries and flex items
  // must retain their on-screen widths when rendered inside the image SVG.
  const nodes = [el, ...el.querySelectorAll<HTMLElement>("*")].filter((node) => node instanceof HTMLElement);
  const sizes = nodes.map((node, index) => {
    const rect = node.getBoundingClientRect();
    const computed = getComputedStyle(node);
    const previous = node.getAttribute("data-invoice-capture-size");
    node.setAttribute("data-invoice-capture-size", String(index));
    return { node, previous, width: rect.width, height: rect.height, display: computed.display };
  });
  let canvas: HTMLCanvasElement;
  try {
    canvas = await domToCanvas(el, {
      scale,
      backgroundColor: "#ffffff",
      onCloneNode: (root) => {
        if (!(root instanceof HTMLElement)) return;
        for (const node of [root, ...root.querySelectorAll<HTMLElement>("*")]) {
          if (!(node instanceof HTMLElement)) continue;
          const index = node.getAttribute("data-invoice-capture-size");
          const size = index === null ? undefined : sizes[Number(index)];
          if (size && !["inline", "none", "contents", "table-row", "table-cell"].includes(size.display)) {
            node.style.setProperty("box-sizing", "border-box", "important");
            node.style.setProperty("width", `${size.width}px`, "important");
            node.style.setProperty("min-width", `${size.width}px`, "important");
            node.style.setProperty("max-width", `${size.width}px`, "important");
            node.style.setProperty("height", `${size.height}px`, "important");
            node.style.setProperty("flex-shrink", "0", "important");
          }
          if (node.matches("h1, dt") || (node.tagName === "SPAN" && node.closest(".invoice-details"))) node.style.setProperty("white-space", "nowrap", "important");
          if (node.tagName === "H1") {
            node.style.setProperty("width", "max-content", "important");
            node.style.setProperty("max-width", "none", "important");
          }
          if (node.hasAttribute("data-invoice-snapshot-ignore")) node.style.visibility = "hidden";
          node.removeAttribute("data-invoice-capture-size");
        }
      },
    });
  } finally {
    sizes.forEach(({ node, previous }) => previous === null ? node.removeAttribute("data-invoice-capture-size") : node.setAttribute("data-invoice-capture-size", previous));
  }

  if (canvas.width === 0 || canvas.height === 0) {
    throw new Error("Could not render invoice capture");
  }

  return canvas;
}

async function fetchPrintPdfBlob(printHref: string): Promise<Blob> {
  const apiHref = documentInvoicePdfApiHrefFromPrintHref(printHref);
  const res = await fetch(apiHref, { credentials: "include" });
  if (!res.ok) {
    let message = `PDF generation failed (${res.status})`;
    try {
      const json = (await res.json()) as { error?: string };
      if (json.error) message = json.error;
    } catch {
      /* non-JSON body */
    }
    throw new Error(message);
  }
  const blob = await res.blob();
  if (blob.size < 2_000) {
    throw new Error("Invoice PDF render was blank");
  }
  return blob;
}

function triggerDownload(blob: Blob, fileName: string) {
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

export type DownloadInvoiceSnapshotInput = {
  rootEl: HTMLElement;
  printHref: string;
  /** Complete FBR audit trail text from the server, or null when the user may not download it. */
  auditText: string | null;
  invoiceNumber: string;
  customerName?: string | null;
};

export async function downloadInvoiceSnapshot(input: DownloadInvoiceSnapshotInput): Promise<void> {
  const [{ domToCanvas }, { default: JSZip }] = await Promise.all([
    import("modern-screenshot"),
    import("jszip"),
  ]);
  const names = buildInvoiceSnapshotFileNames(input.invoiceNumber, input.customerName);
  const auditText = input.auditText;
  if (auditText !== null && !auditText.trim()) {
    throw new Error("FBR audit trail is empty");
  }

  await withLightDocumentTheme(async () => {
    const [pdfBlob, screenCanvas] = await Promise.all([
      fetchPrintPdfBlob(input.printHref),
      canvasFromElement(input.rootEl, domToCanvas),
    ]);
    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      screenCanvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Could not capture invoice screen"));
      }, "image/png");
    });

    const zip = new JSZip();
    zip.file(names.screenPng, pngBlob);
    if (auditText !== null) zip.file(names.auditTxt, auditText);
    zip.file(names.pdf, pdfBlob);

    const zipBlob = await zip.generateAsync({ type: "blob" });
    triggerDownload(zipBlob, names.zip);
  });
}
