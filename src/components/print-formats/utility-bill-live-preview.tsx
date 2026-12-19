"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "@/components/language-provider";
import { UTILITY_BILL_TEMPLATE_ID, type BillHeaderConfig, type UtilityBillConfig } from "@/lib/invoice-templates/utility-bill/config";
import { renderBillPreviewHtml } from "@/lib/invoice-templates/utility-bill/preview-sample";
import { normalizeUtilityBillSettings, type UtilityBillSettingsInput } from "@/lib/invoice-templates/utility-bill/settings";

/** A4 at 96 dpi, the same page size the standard invoice preview uses. */
const PAGE_WIDTH_PX = 794;
const PAGE_HEIGHT_PX = 1123;
/** Preview-only breathing room above the bill; the printed bill is untouched. */
function withPreviewPadding(html: string) {
  const style = "<style>html{background:#fff}body{padding-top:28px!important;box-sizing:border-box}</style>";
  return html.includes("</head>") ? html.replace("</head>", `${style}</head>`) : style + html;
}

/** Padding of the preview card (p-4 on each side). */
const CARD_PADDING_PX = 32;
const MIN_ZOOM = 0.3;

/**
 * Live sample of the electricity bill with the company's settings as they are being edited.
 * Full width under the menu row, like the standard invoice preview: the A4 page scales to fit the
 * card on phones and scrolls inside it. When the form is not valid yet, the preview keeps showing
 * the last saved settings.
 */
export function UtilityBillLivePreview({
  settings,
  savedConfig,
  company,
  templateId = UTILITY_BILL_TEMPLATE_ID,
  onHeaderChange,
  zoomOverride = null,
}: {
  settings: UtilityBillSettingsInput;
  templateId?: string;
  savedConfig: UtilityBillConfig;
  company: { name: string; ntn: string; strn: string; address: string; province: string };
  /** Receives the header layout after the logo or title is dragged in the preview. */
  onHeaderChange?: (header: BillHeaderConfig) => void;
  /** Fixed zoom (1 = 100%). Null fits the page to the card width. */
  zoomOverride?: number | null;
}) {
  const { t } = useI18n();
  const cardRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const interactive = Boolean(onHeaderChange);
  const { html, valid } = useMemo(() => {
    const normalized = normalizeUtilityBillSettings(settings, templateId);
    const config: UtilityBillConfig = normalized.ok
      ? { ...normalized.value, sellerLogo: savedConfig.sellerLogo }
      : savedConfig;
    return { html: renderBillPreviewHtml(config, company, templateId, { interactive }), valid: normalized.ok };
  }, [settings, savedConfig, company, templateId, interactive]);

  useEffect(() => {
    if (!onHeaderChange) return;
    function onMessage(event: MessageEvent) {
      if (event.source !== frameRef.current?.contentWindow) return;
      const data = event.data as { type?: string; header?: BillHeaderConfig } | null;
      if (data?.type === "bill-header" && data.header) onHeaderChange?.(data.header);
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [onHeaderChange]);

  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    function fitToWidth() {
      const available = card!.clientWidth - CARD_PADDING_PX;
      setZoom(zoomOverride ?? Math.min(1, Math.max(MIN_ZOOM, available / PAGE_WIDTH_PX)));
    }
    fitToWidth();
    const observer = new ResizeObserver(fitToWidth);
    observer.observe(card);
    return () => observer.disconnect();
  }, [zoomOverride]);

  return (
    <section aria-label={t("invoice.billSettings.previewTitle")} className="flex h-full min-h-0 min-w-0 flex-col gap-2">
      {!valid ? <p className="text-xs text-muted-foreground">{t("invoice.billSettings.previewStale")}</p> : null}
      <div
        ref={cardRef}
        className="min-h-0 flex-1 overflow-auto bg-transparent p-4"
      >
        <div className="mx-auto" style={{ width: PAGE_WIDTH_PX * zoom, height: PAGE_HEIGHT_PX * zoom }}>
          <iframe
            ref={frameRef}
            title={t("invoice.billSettings.previewTitle")}
            srcDoc={withPreviewPadding(html)}
            className="block border-0 bg-white"
            style={{
              width: PAGE_WIDTH_PX,
              height: PAGE_HEIGHT_PX,
              transform: `scale(${zoom})`,
              transformOrigin: "top left",
            }}
          />
        </div>
      </div>
    </section>
  );
}
