"use server";
import { requireSession } from "@/lib/auth/session";
import { resolveWebhookDeploymentUrl } from "@/lib/app-url";
import {
  saveWebhook,
  webhookSettings,
  decryptLlmSecret,
} from "@/lib/whatsapp/inbox/server";
async function actor(tenant: string) {
  const user = await requireSession();
  if (user.role !== "superadmin" && user.tenantId !== tenant)
    throw new Error("Forbidden");
  return user;
}
export async function loadInboxWebhook(tenant: string) {
  const user = await actor(tenant);
  const { config } = await webhookSettings(tenant, user.role);
  return config
    ? {
        appId: config.appId,
        key: config.webhookKey,
        callbackUrl: `${resolveWebhookDeploymentUrl()}/api/whatsapp/webhook/${config.webhookKey}`,
        configured: Boolean(config.appId.trim() && config.appSecretEncrypted.trim()),
        hasSecret: Boolean(config.appSecretEncrypted.trim()),
        token: decryptLlmSecret(config.verifyTokenEncrypted),
        verifiedAt: config.verifiedAt,
        lastEventAt: config.lastEventAt,
      }
    : null;
}
export async function saveInboxWebhook(
  tenant: string,
  appId: string,
  secret: string,
) {
  const user = await actor(tenant);
  await saveWebhook(tenant, user.role, appId, secret);
  return loadInboxWebhook(tenant);
}
