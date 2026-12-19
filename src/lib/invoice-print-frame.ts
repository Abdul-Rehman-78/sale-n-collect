/** Minimal print document shell — shared by browser Print and snapshot PDF. */
export function collectPrintStylesheets(styleSourceDoc: Document) {
  const styleLinks = Array.from(styleSourceDoc.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'))
    .map((link) => `<link rel="stylesheet" href="${link.href}" />`)
    .join("\n");
  const inlineStyles = Array.from(styleSourceDoc.querySelectorAll<HTMLStyleElement>("style"))
    .map((style) => style.outerHTML)
    .join("\n");
  return { styleLinks, inlineStyles };
}

export function buildInvoicePrintFrameHtmlFromStrings(
  invoiceOuterHtml: string,
  styleLinkHrefs: string[],
  inlineStyleTags: string[]
): string {
  const styleLinks = styleLinkHrefs
    .map((href) => `<link rel="stylesheet" href="${href}" />`)
    .join("\n");
  const inlineStyles = inlineStyleTags.join("\n");

  return buildInvoicePrintFrameDocument(invoiceOuterHtml, styleLinks, inlineStyles);
}

export function buildInvoicePrintFrameHtml(invoiceOuterHtml: string, styleSourceDoc: Document): string {
  const { styleLinks, inlineStyles } = collectPrintStylesheets(styleSourceDoc);
  return buildInvoicePrintFrameDocument(invoiceOuterHtml, styleLinks, inlineStyles);
}

function buildInvoicePrintFrameDocument(
  invoiceOuterHtml: string,
  styleLinks: string,
  inlineStyles: string
): string {
  return `<!DOCTYPE html>
<html lang="en" dir="ltr">
<head>
<meta charset="utf-8" />
<title></title>
${styleLinks}
${inlineStyles}
<style>
  @page { margin: 10mm; size: A4; }
  html, body { margin: 0; padding: 0; background: #fff; color: #000; color-scheme: light; }
</style>
</head>
<body>
${invoiceOuterHtml}
</body>
</html>`;
}

export type InvoicePrintFrameParts = {
  invoiceOuterHtml: string;
  styleLinkHrefs: string[];
  inlineStyleTags: string[];
};

export function prepareInvoiceOuterHtml(source: HTMLElement, baseUrl: string): string {
  const clone = source.cloneNode(true) as HTMLElement;
  clone.querySelectorAll("img").forEach((img) => {
    const src = img.getAttribute("src");
    if (!src || src.startsWith("data:")) return;
    try {
      img.setAttribute("src", new URL(src, baseUrl).href);
    } catch {
      /* keep original */
    }
  });
  return clone.outerHTML;
}
