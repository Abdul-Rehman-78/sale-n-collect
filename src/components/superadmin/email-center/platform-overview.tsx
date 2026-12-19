"use client";

import { useI18n } from "@/components/language-provider";
import { EmailReadinessGrid, EmailReadinessTile, healthToneFor } from "@/components/email-center/ui";
import { attentionTotal, healthLabelKey } from "./health-view";
import { platformEmailHref } from "./email-tabs";
import { isPlatformSendKey } from "./platform-connections";
import type { PlatformEmailView, PlatformRouteCard } from "./view-types";

function activeSendRoute(routes: PlatformRouteCard[]): PlatformRouteCard | null {
  return routes.find((route) => isPlatformSendKey(route.key) && route.connection?.active) ?? null;
}

function isSmtpRoute(route: PlatformRouteCard): boolean {
  return route.key === "platform_smtp_send";
}

/** Readiness row for the platform: sending, receiving, OAuth clients and attention. */
export function PlatformOverviewTiles({ view }: { view: PlatformEmailView }) {
  const { t } = useI18n();
  const active = activeSendRoute(view.routes);
  const receiving = view.routes.find((route) => route.key === "platform_resend_receiving") ?? null;
  const attention = attentionTotal(view.pendingRequests, view.orgsNeedingAttention);

  const sendHealth = active?.connection?.health ?? null;
  const receiveHealth = receiving?.connection?.health ?? null;

  return (
    <EmailReadinessGrid>
      <EmailReadinessTile
        label={t("emailSuper.tile.sending")}
        tone={sendHealth ? healthToneFor(sendHealth) : "not_enabled"}
        statusLabel={sendHealth ? t(healthLabelKey(sendHealth)) : t("emailSuper.health.not_configured")}
        detail={active ? t("emailSuper.tile.active_detail", { kind: isSmtpRoute(active) ? "SMTP" : "Resend" }) : undefined}
      />
      <EmailReadinessTile
        label={t("emailSuper.tile.receiving")}
        tone={receiveHealth ? healthToneFor(receiveHealth) : "not_enabled"}
        statusLabel={receiveHealth ? t(healthLabelKey(receiveHealth)) : t("emailSuper.health.not_configured")}
        detail={receiving?.connection?.active ? t("emailSuper.tile.active_detail", { kind: "Resend" }) : undefined}
      />
      <EmailReadinessTile
        label={t("emailSuper.tile.oauth_clients")}
        tone={view.oauthClientsConfigured ? "ready" : "not_enabled"}
        statusLabel={view.oauthClientsConfigured ? t("emailSuper.tile.configured") : t("emailSuper.tile.not_configured")}
      />
      <EmailReadinessTile
        label={t("emailSuper.tile.attention")}
        tone={attention > 0 ? "warning" : "ready"}
        statusLabel={
          attention > 0
            ? t("emailSuper.tile.attention_count", { count: attention })
            : t("emailSuper.tile.attention_clear")
        }
        action={attention > 0 ? { label: t("emailSuper.overview.attention_link"), href: platformEmailHref("requests") } : undefined}
      />
    </EmailReadinessGrid>
  );
}
