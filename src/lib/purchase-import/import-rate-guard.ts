import "server-only";

import { getAppSetting, setAppSetting } from "@/lib/app-settings";
import { IMPORT_RATE_LIMIT, takeImportSlot } from "@/lib/purchase-import/import-rate";

const IMPORT_RATE_KEY = "import_rate_stamps";

export async function assertImportRate() {
  const raw = await getAppSetting(IMPORT_RATE_KEY);
  let stamps: number[] = [];
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) stamps = parsed.filter((stamp) => typeof stamp === "number");
    } catch {
      stamps = [];
    }
  }
  const taken = takeImportSlot(stamps, Date.now());
  if (!taken.ok) {
    throw new Error(`Too many imports. Wait a minute and try again. You can import ${IMPORT_RATE_LIMIT} files a minute.`);
  }
  await setAppSetting(IMPORT_RATE_KEY, JSON.stringify(taken.stamps));
}
