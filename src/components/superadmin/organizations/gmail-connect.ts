"use client";

import { openCompanyErp } from "@/actions/platform";

import { gmailStartHref, type GmailConnectionKey } from "./gmail-connect-model";

/**
 * Selects the company, then sends the browser to the Gmail start route. The start route
 * reads the company from the session, so the selection must come first. Returns a message
 * only when the company could not be selected.
 */
export async function startGmailConnect(
  tenantId: string,
  connectionKey: GmailConnectionKey,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const selected = await openCompanyErp(tenantId);
  if (!selected.ok) return { ok: false, message: selected.message };
  window.location.assign(gmailStartHref(connectionKey));
  return { ok: true };
}
