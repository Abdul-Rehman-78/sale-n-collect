"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { toast } from "sonner";

import { isEmailOauthErrorCode } from "@/lib/email-center/oauth/messages";

import { providerLogoFor } from "../ui/email-provider-logo";
import { InlineNotice, useTr, type Tr } from "./org-primitives";

type Notice = { tone: "error" | "success" | "info"; text: string };

/** Copy for a Gmail outcome code from the OAuth routes. Unknown codes get the generic message. */
function oauthErrorCopy(t: Tr, code: string): string {
  return isEmailOauthErrorCode(code) ? t(`email.oauth.error.${code}`) : t("emailOrg.common.error");
}

/**
 * Shows the result of the Gmail connection on the settings page. Google returns here with
 * ?email_oauth=...; the grant is already saved and both Gmail routes are ready, so a success
 * only shows the connected notice. Errors show the outcome copy. The query string is cleared
 * once read, so a reload does not repeat the notice.
 */
export function GmailOauthReturn() {
  const t = useTr();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [notice, setNotice] = useState<Notice | null>(null);
  const handled = useRef(false);

  const outcome = params.get("email_oauth");
  const provider = params.get("provider");
  const code = params.get("code") ?? "";

  useEffect(() => {
    if (handled.current || provider !== "gmail" || !outcome) return;
    handled.current = true;
    router.replace(pathname, { scroll: false });

    if (outcome === "error") {
      setNotice({ tone: "error", text: oauthErrorCopy(t, code) });
      return;
    }
    if (outcome === "disconnected") {
      setNotice({ tone: "success", text: t("email.oauth.success.disconnected") });
      router.refresh();
      return;
    }
    if (outcome === "connected") {
      const logo = providerLogoFor("gmail");
      toast.success(t("email.oauth.success.connected"), {
        icon: logo.kind === "logo" ? <img src={logo.src} alt="" width={20} height={20} className="size-5 object-contain" /> : undefined,
      });
      router.refresh();
    }
  }, [outcome, provider, code, pathname, router, t]);

  if (!notice) return null;
  return (
    <div className="min-w-0 pb-4">
      <InlineNotice tone={notice.tone}>{notice.text}</InlineNotice>
    </div>
  );
}
