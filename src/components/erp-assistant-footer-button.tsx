"use client";

import { useSyncExternalStore } from "react";
import { AssistantMark } from "@/components/insights/assistant/assistant-mark";
import { useErpAssistantChrome } from "@/components/erp-assistant-chrome";
import { useI18n } from "@/components/language-provider";
import { cn } from "@/lib/utils";

const mobileQuery = "(max-width: 767px)";

function subscribeMobile(callback: () => void) {
  const query = window.matchMedia(mobileQuery);
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
}

const mobileSnapshot = () => window.matchMedia(mobileQuery).matches;
const serverMobileSnapshot = () => false;

/** Sidebar-footer launcher for the ERP assistant. Hidden on the desktop rail's phone duplicate. */
export function ErpAssistantFooterButton({
  enabled = false,
  drawer = false,
  onOpen,
  className,
}: {
  enabled?: boolean;
  drawer?: boolean;
  onOpen?: () => void;
  className?: string;
}) {
  const { t } = useI18n();
  const chrome = useErpAssistantChrome();
  const isMobile = useSyncExternalStore(subscribeMobile, mobileSnapshot, serverMobileSnapshot);
  if (!enabled || !chrome?.allowed) return null;
  // Desktop sidebar stays mounted below `md` (`hidden md:block`). Only the visible footer owns the orb.
  if (drawer ? !isMobile : isMobile) return null;

  return (
    <button
      type="button"
      data-assistant-launcher=""
      className={cn(
        "jadeedx-assistant-launcher jadeedx-assistant-launcher--footer",
        "active:scale-[0.96]",
        className
      )}
      aria-label={chrome.expanded ? t("assistant.close") : t("assistant.openChat")}
      aria-expanded={chrome.expanded}
      title={t("assistant.ask")}
      onClick={() => {
        chrome.toggle();
        if (drawer) onOpen?.();
      }}
    >
      <AssistantMark className="jadeedx-launcher-orb" />
    </button>
  );
}
