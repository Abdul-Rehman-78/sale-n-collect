"use client";
import { useEffect, useState } from "react";
import {
  loadInboxWebhook,
  saveInboxWebhook,
} from "@/actions/whatsapp-inbox-settings";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/components/language-provider";
import { Copy } from "lucide-react";
import { toast } from "sonner";
export function InboxWebhookSettings({ tenantId }: { tenantId: string }) {
  const { t } = useI18n();
  const [config, setConfig] =
    useState<Awaited<ReturnType<typeof loadInboxWebhook>>>(null);
  const [appId, setAppId] = useState("");
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void loadInboxWebhook(tenantId)
      .then((c) => {
        setConfig(c);
        setAppId(c?.appId ?? "");
      })
      .catch(() => {});
  }, [tenantId]);
  return (
    <section className="space-y-3 border-t pt-4">
      <h3 className="font-semibold">{t("inbox.webhook")}</h3>
      <p className="text-sm text-muted-foreground">{t("inbox.setupHelp")}</p>
      {config && (
        <>
          <div className="space-y-3 rounded-xl border bg-muted/20 p-3">
            <label className="block space-y-1.5 text-sm font-medium">
              {t("inbox.callback")}
              <div className="flex min-w-0 gap-2">
                <Input
                  type="url"
                  readOnly
                  value={config.callbackUrl}
                  className="font-mono text-xs"
                  onClick={(e) => e.currentTarget.select()}
                />
                <Button
                  type="button"
                  variant="outline"
                  className="shrink-0"
                  onClick={() =>
                    void navigator.clipboard
                      .writeText(config.callbackUrl)
                      .then(() => toast.success(t("inbox.callbackCopied")))
                      .catch(() => toast.error(t("inbox.error")))
                  }
                >
                  <Copy className="size-4" />
                  {t("inbox.copy")}
                </Button>
              </div>
            </label>
            <label className="block space-y-1.5 text-sm font-medium">
              {t("inbox.verifyToken")}
              <div className="flex min-w-0 gap-2">
                <Input readOnly type="password" value={config.token} />
                <Button
                  type="button"
                  variant="outline"
                  className="shrink-0"
                  onClick={() => void navigator.clipboard.writeText(config.token)}
                >
                  {t("inbox.copy")}
                </Button>
              </div>
            </label>
          </div>
        </>
      )}
      <label className="block space-y-1.5 text-sm">
        Meta App ID
        <Input
          value={appId}
          onChange={(e) => setAppId(e.target.value)}
          inputMode="numeric"
        />
      </label>
      <label className="block space-y-1.5 text-sm">
        Meta App Secret
        <Input
          type="password"
          autoComplete="new-password"
          value={secret}
          placeholder={config?.hasSecret ? t("inbox.keepSecret") : ""}
          onChange={(e) => setSecret(e.target.value)}
        />
      </label>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Button
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              setConfig(await saveInboxWebhook(tenantId, appId, secret));
              setSecret("");
              toast.success(t("inbox.saved"));
            } catch (e) {
              toast.error(e instanceof Error ? e.message : t("inbox.error"));
            } finally {
              setBusy(false);
            }
          }}
        >
          {t("inbox.saveWebhook")}
        </Button>
        {config && (
          <p className="text-sm text-muted-foreground">
            {config.configured
              ? config.verifiedAt
                ? t("inbox.verified")
                : t("inbox.awaitVerification")
              : t("inbox.credentialsPending")}
            {config.configured && (
              <>
                {" "}·{" "}
                {config.lastEventAt
                  ? new Date(config.lastEventAt).toLocaleString()
                  : t("inbox.noEvents")}
              </>
            )}
          </p>
        )}
      </div>
    </section>
  );
}
