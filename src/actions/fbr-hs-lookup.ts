"use server";

import { meterCpu } from "@/lib/cpu-meter";
import { getSessionUser } from "@/lib/auth/session";
import { resolveHsCodeForItemName, resolveHsOptionsForItemName } from "@/lib/fbr-hs-lookup";

async function lookupHsCodeForItemNameImpl(itemName: string) {
  const user = await getSessionUser();
  if (!user) throw new Error("Unauthorized");

  const hsCode = await resolveHsCodeForItemName(itemName, user.tenantId);
  return hsCode ? { hsCode } : null;
}

/** Resolve multiple editor lines in one authenticated request. */
async function lookupHsCodesForItemNamesImpl(itemNames: string[]) {
  const user = await getSessionUser();
  if (!user) throw new Error("Unauthorized");
  if (itemNames.length > 100) throw new Error("Too many HS lookups in one request");
  return Promise.all(itemNames.map(async (name) => {
    try {
      const hsCode = await resolveHsCodeForItemName(name, user.tenantId);
      return hsCode ? { hsCode } : null;
    } catch {
      return null;
    }
  }));
}

/** Ranked HS options for the user to pick from; the first option is the auto-filled code. */
async function lookupHsOptionsForItemNameImpl(itemName: string) {
  const user = await getSessionUser();
  if (!user) throw new Error("Unauthorized");
  return resolveHsOptionsForItemName(itemName, user.tenantId);
}

// CPU audit #7 (P1): every editor action reports its own cost.
export async function lookupHsCodeForItemName(...args: Parameters<typeof lookupHsCodeForItemNameImpl>): ReturnType<typeof lookupHsCodeForItemNameImpl> {
  return meterCpu("action:fbr-hs-lookup.lookupHsCodeForItemName", () => lookupHsCodeForItemNameImpl(...args));
}

export async function lookupHsCodesForItemNames(...args: Parameters<typeof lookupHsCodesForItemNamesImpl>): ReturnType<typeof lookupHsCodesForItemNamesImpl> {
  return meterCpu("action:fbr-hs-lookup.lookupHsCodesForItemNames", () => lookupHsCodesForItemNamesImpl(...args));
}

export async function lookupHsOptionsForItemName(...args: Parameters<typeof lookupHsOptionsForItemNameImpl>): ReturnType<typeof lookupHsOptionsForItemNameImpl> {
  return meterCpu("action:fbr-hs-lookup.lookupHsOptionsForItemName", () => lookupHsOptionsForItemNameImpl(...args));
}
