"use client";

import { memo, useCallback, useEffect, useRef } from "react";
import { CheckCheck, X } from "lucide-react";
import { useI18n } from "@/components/language-provider";
import { formatWhatsAppTime } from "./test-chat-media-utils";

export const WhatsAppImageBubble = memo(function WhatsAppImageBubble({
  mediaUrl,
  caption,
  fileName,
  createdAt,
  showTail = true,
}: {
  mediaUrl?: string;
  caption?: string;
  fileName?: string;
  createdAt: number;
  showTail?: boolean;
}) {
  const { t } = useI18n();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const pressedOutsideRef = useRef(false);
  const timeText = formatWhatsAppTime(createdAt);
  const trimmedCaption = caption?.trim() ?? "";

  const openLightbox = useCallback(() => {
    if (!mediaUrl) return;
    dialogRef.current?.showModal();
  }, [mediaUrl]);

  const closeLightbox = useCallback(() => {
    dialogRef.current?.close();
  }, []);

  // Fallback for browsers (e.g. Safari) without `closedby="any"` support on <dialog>
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || "closedBy" in HTMLDialogElement.prototype) return;

    const isOutside = (event: PointerEvent) => {
      const rect = dialog.getBoundingClientRect();
      return (
        event.clientX < rect.left ||
        event.clientX > rect.right ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom
      );
    };
    const onPointerDown = (event: PointerEvent) => {
      pressedOutsideRef.current = isOutside(event);
    };
    const onPointerUp = (event: PointerEvent) => {
      if (pressedOutsideRef.current && isOutside(event)) {
        dialog.close();
      }
      pressedOutsideRef.current = false;
    };
    dialog.addEventListener("pointerdown", onPointerDown);
    dialog.addEventListener("pointerup", onPointerUp);
    return () => {
      dialog.removeEventListener("pointerdown", onPointerDown);
      dialog.removeEventListener("pointerup", onPointerUp);
    };
  }, []);

  return (
    <>
      <div
        className={`relative max-w-[82%] self-end rounded-[12px] bg-[#D9FDD3] p-1 text-[#111B21] shadow-[0_1px_1px_rgba(11,20,26,0.12)] dark:bg-[#005C4B] dark:text-[#E9EDEF]${showTail ? " rounded-se-none" : ""}`}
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

        <button
          type="button"
          onClick={openLightbox}
          aria-label={t("ai.testChat.openImage")}
          className="group relative block w-full overflow-hidden rounded-[9px] bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00A884]"
        >
          {mediaUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={mediaUrl}
              alt={trimmedCaption || fileName || t("ai.testChat.openImage")}
              className="max-h-[260px] w-full min-w-[170px] max-w-[260px] object-cover transition-transform duration-150 group-hover:scale-[1.01]"
            />
          ) : (
            <div className="grid h-32 w-48 place-items-center text-xs text-muted-foreground">
              {fileName || "Image"}
            </div>
          )}

          {!trimmedCaption && (
            <span
              dir="ltr"
              className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-end gap-1 bg-gradient-to-t from-black/60 via-black/20 to-transparent px-2.5 pt-5 pb-1.5 text-[11px] font-medium tabular-nums text-white"
            >
              <span>{timeText}</span>
              <CheckCheck className="size-3.5 text-[#53BDEB]" aria-hidden="true" />
            </span>
          )}
        </button>

        {trimmedCaption && (
          <div className="px-2 pt-1.5 pb-0.5">
            <p dir="auto" className="whitespace-pre-wrap break-words text-[13.5px] leading-snug">
              {trimmedCaption}
            </p>
            <div dir="ltr" className="mt-0.5 flex items-center justify-end gap-1 text-[11px] tabular-nums text-[#667781] dark:text-[#A6C5BE]">
              <span>{timeText}</span>
              <CheckCheck className="size-3.5 text-[#53BDEB]" aria-hidden="true" />
            </div>
          </div>
        )}
      </div>

      {/* Native top-layer modal image lightbox */}
      <dialog
        ref={dialogRef}
        aria-label={trimmedCaption || fileName || t("ai.testChat.openImage")}
        {...({ closedby: "any" } as Record<string, string>)}
        className="wa-lightbox-dialog"
      >
        <div className="relative flex max-h-[88dvh] max-w-full flex-col items-center gap-2">
          <button
            type="button"
            onClick={closeLightbox}
            aria-label={t("ai.close")}
            title={t("ai.close")}
            className="ms-auto inline-flex size-10 items-center justify-center rounded-full bg-black/65 text-white transition hover:bg-black/85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
          {mediaUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={mediaUrl}
              alt={trimmedCaption || fileName || t("ai.testChat.openImage")}
              className="max-h-[76dvh] max-w-full rounded-xl object-contain shadow-2xl"
            />
          )}
          {trimmedCaption && (
            <p dir="auto" className="max-w-lg rounded-xl bg-black/70 px-3.5 py-2 text-center text-sm text-white">
              {trimmedCaption}
            </p>
          )}
        </div>
      </dialog>
    </>
  );
});
