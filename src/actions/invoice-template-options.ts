"use server";

import { getPlatformSetting } from "@/lib/app-settings";
import { requireSession } from "@/lib/auth/session";
import {
  INVOICE_CATEGORY_OPTIONS_KEY,
  normalizeCategoryLabel,
  parseCategoryOptions,
  withCategoryAdded,
} from "@/lib/invoice-templates/category-options";
import { mutatePlatformSetting } from "@/lib/platform-setting-store";

/** Platform-wide customer categories used by electricity bill dropdowns. */
export async function listInvoiceCategoryOptions(): Promise<string[]> {
  await requireSession();
  return parseCategoryOptions(await getPlatformSetting(INVOICE_CATEGORY_OPTIONS_KEY));
}

/** Adds a category to the shared list and returns the updated list. Duplicates are ignored. */
export async function addInvoiceCategoryOption(input: string): Promise<{ label: string; options: string[] }> {
  await requireSession();
  const label = normalizeCategoryLabel(input);
  if (!label) throw new Error("Enter a category name (up to 60 characters).");

  const options = await mutatePlatformSetting(INVOICE_CATEGORY_OPTIONS_KEY, (raw) => {
    const next = withCategoryAdded(parseCategoryOptions(raw), label);
    return { value: JSON.stringify(next), result: next };
  });
  return { label, options };
}
