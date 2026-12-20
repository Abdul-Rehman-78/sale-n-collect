import Image from "next/image";
import { Check, Copy, ExternalLink, MessageCircle, Phone } from "lucide-react";
import type { WhatsAppButtonPreview } from "@/lib/superadmin/template-catalog-list";
import { reactNodesFromWhatsAppBody } from "@/lib/whatsapp/format-body";
import { useI18n } from "@/components/language-provider";

/**
 * Renders a WhatsApp template the way it looks in a chat: incoming bubble with the body text,
 * then the template buttons. Colors follow WhatsApp's own chat palette on purpose.
 */
export function WhatsAppChatPreview({
  bodyText,
  buttons,
  businessName = "Amekit Sales and Collect",
  documentFileName,
  headerText,
  headerFormat,
  footerText,
}: {
  bodyText: string;
  buttons: WhatsAppButtonPreview[];
  businessName?: string;
  documentFileName?: string;
  headerText?: string;
  headerFormat?: string;
  footerText?: string;
}) {
  const { t } = useI18n();
  const time = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return (
    <div className="min-w-0 overflow-hidden rounded-2xl border border-[var(--color-border-subtle)]" style={{ background: "#efeae2" }}>
      <div className="flex items-center gap-3 px-4 py-3" style={{ background: "#008069", color: "#ffffff" }}>
        <div className="flex size-9 items-center justify-center rounded-full bg-white/20 text-sm font-semibold">
          {businessName.charAt(0)}
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{businessName}</p>
          <p className="text-xs opacity-80">Business account</p>
        </div>
      </div>
      <div className="px-3 py-5 sm:px-5">
        <div className="max-w-[92%] overflow-hidden rounded-lg rounded-tl-none shadow-sm" style={{ background: "#ffffff", color: "#111b21" }}>
          {documentFileName || (headerFormat && headerFormat !== "TEXT") ? (
            <div
              className="flex items-center gap-3 border-b px-3 py-2.5"
              style={{ borderColor: "#e9edef", background: "#ffffff" }}
            >
              {/* Same PDF icon as the WhatsApp inbox attachment, drawn without a container. */}
              <Image src="/branding/pdf-icon.png" alt="" width={30} height={36} aria-hidden className="h-9 w-auto shrink-0 object-contain" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] leading-tight" style={{ color: "#111b21" }}>
                  {documentFileName || `${headerFormat} · ${t("studio.metaMediaUnavailable")}`}
                </p>
                <p className="mt-0.5 text-xs leading-tight" style={{ color: "#667781" }}>
                  {documentFileName ? "PDF" : headerFormat}
                </p>
              </div>
            </div>
          ) : null}
          {headerText ? <div className="break-words px-3 pt-2 text-sm font-semibold whitespace-pre-wrap">{reactNodesFromWhatsAppBody(headerText)}</div> : null}
          <div className="break-words px-3 pb-1.5 pt-2 text-[14.5px] leading-[1.45] whitespace-pre-wrap">
            {reactNodesFromWhatsAppBody(bodyText)}
          </div>
          <div className="flex justify-end px-3 pb-1.5 text-[11px]" style={{ color: "#667781" }}>
            {footerText ? <span className="me-auto whitespace-pre-wrap break-words">{footerText}</span> : null}
            {time}
          </div>
          {buttons.length > 0 ? (
            <div className="border-t" style={{ borderColor: "#e9edef" }}>
              {buttons.map((button) => (
                <div
                  key={`${button.kind}-${button.label}`}
                  className="flex items-center justify-center gap-2 px-3 py-2.5 text-sm font-medium"
                  style={{ color: "#00a5f4" }}
                >
                  {button.kind === "copy_code" ? (
                    <Copy className="size-4" aria-hidden />
                  ) : button.kind === "url" ? (
                    <ExternalLink className="size-4" aria-hidden />
                  ) : button.kind === "phone" ? <Phone className="size-4" aria-hidden /> : button.kind === "quick_reply" ? <MessageCircle className="size-4" aria-hidden /> : null}
                  <span>{button.label}</span>
                  {button.kind === "copy_code" && button.value ? (
                    <span className="inline-flex items-center gap-1 rounded bg-[#f0f2f5] px-1.5 py-0.5 font-mono text-xs" style={{ color: "#111b21" }}>
                      <Check className="size-3" aria-hidden />
                      {button.value}
                    </span>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
