import type {
  CompanyStorageBreakdown,
  StorageEnforcementMode,
  StorageLevel,
  StorageLimitMode,
} from "./types";

export const BYTES_PER_KB = 1024;
export const BYTES_PER_MB = 1024 * 1024;
export const BYTES_PER_GB = 1024 * 1024 * 1024;

export const STORAGE_WARN_PERCENT = 80;
export const STORAGE_CRITICAL_PERCENT = 95;

export function mbToBytes(mb: number | null | undefined): number | null {
  if (mb === null || mb === undefined || !Number.isFinite(mb) || mb <= 0) return null;
  return Math.round(mb * BYTES_PER_MB);
}

export function dataUrlByteLength(dataUrl: string | null | undefined): number {
  if (!dataUrl || typeof dataUrl !== "string") return 0;
  const trimmed = dataUrl.trim();
  if (!trimmed.toLowerCase().startsWith("data:")) return 0;
  const comma = trimmed.indexOf(",");
  if (comma < 0) return 0;
  const base64 = trimmed.slice(comma + 1);
  if (!base64) return 0;
  return Math.ceil((base64.length * 3) / 4);
}

function formatUnitValue(value: number, unit: string): string {
  const rounded = value >= 100 ? Math.round(value).toString() : Number(value.toFixed(value >= 10 ? 1 : 2)).toString();
  return `${rounded} ${unit}`;
}

export function formatStorageBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < BYTES_PER_KB) return `${Math.round(bytes)} B`;
  if (bytes < BYTES_PER_MB) return formatUnitValue(bytes / BYTES_PER_KB, "KB");
  if (bytes < BYTES_PER_GB) return formatUnitValue(bytes / BYTES_PER_MB, "MB");
  return formatUnitValue(bytes / BYTES_PER_GB, "GB");
}

export function formatStorageMb(mb: number | null | undefined): string {
  if (mb === null || mb === undefined || !Number.isFinite(mb) || mb <= 0) return "Unlimited";
  if (mb >= 1024) {
    const gb = mb / 1024;
    const text = Number.isInteger(gb) ? String(gb) : Number(gb.toFixed(2)).toString();
    return `${text} GB`;
  }
  return `${Math.round(mb)} MB`;
}

export function resolveEffectiveStorageLimit(input: {
  planLimitMb: number | null | undefined;
  overrideMode?: StorageLimitMode | string | null;
  overrideLimitMb?: number | null;
}): {
  limitMb: number | null;
  limitBytes: number | null;
  source: "plan" | "override" | "unlimited";
} {
  const mode = input.overrideMode === "unlimited" || input.overrideMode === "custom" ? input.overrideMode : "plan";

  if (mode === "unlimited") {
    return { limitMb: null, limitBytes: null, source: "unlimited" };
  }

  if (mode === "custom") {
    const mb =
      input.overrideLimitMb !== null && input.overrideLimitMb !== undefined && input.overrideLimitMb > 0
        ? input.overrideLimitMb
        : null;
    if (mb === null) return { limitMb: null, limitBytes: null, source: "unlimited" };
    return { limitMb: mb, limitBytes: mbToBytes(mb), source: "override" };
  }

  const planMb =
    input.planLimitMb !== null && input.planLimitMb !== undefined && input.planLimitMb > 0
      ? input.planLimitMb
      : null;
  if (planMb === null) return { limitMb: null, limitBytes: null, source: "unlimited" };
  return { limitMb: planMb, limitBytes: mbToBytes(planMb), source: "plan" };
}

export function evaluateStorageStatus(
  usedBytes: number,
  limitBytes: number | null,
): {
  level: StorageLevel;
  percentUsed: number | null;
  remainingBytes: number | null;
} {
  if (limitBytes === null || !Number.isFinite(limitBytes) || limitBytes <= 0) {
    return { level: "ok", percentUsed: null, remainingBytes: null };
  }
  const safeUsed = Math.max(0, Number.isFinite(usedBytes) ? usedBytes : 0);
  const rawPercent = (safeUsed / limitBytes) * 100;
  const percentUsed = Math.min(999, Math.round(rawPercent * 10) / 10);
  const remainingBytes = Math.max(0, limitBytes - safeUsed);

  let level: StorageLevel = "ok";
  if (safeUsed >= limitBytes) level = "full";
  else if (rawPercent >= STORAGE_CRITICAL_PERCENT) level = "critical";
  else if (rawPercent >= STORAGE_WARN_PERCENT) level = "warning";

  return { level, percentUsed, remainingBytes };
}

export function normalizeEnforcementMode(value: string | null | undefined): StorageEnforcementMode {
  return value === "warn_only" ? "warn_only" : "block_uploads";
}

export function emptyStorageBreakdown(dbBytes = 0): CompanyStorageBreakdown {
  return {
    whatsappMediaBytes: 0,
    knowledgeBaseBytes: 0,
    mailboxFilesBytes: 0,
    documentUploadsBytes: 0,
    brandingLogoBytes: 0,
    databaseRecordsBytes: Math.max(0, dbBytes),
    pdfCacheBytes: 0,
    topTables: [],
  };
}

export function parseStorageBreakdown(raw: unknown, fallbackDbBytes = 0): CompanyStorageBreakdown {
  const base = emptyStorageBreakdown(fallbackDbBytes);
  if (!raw || typeof raw !== "object") return base;
  const obj = raw as Record<string, unknown>;
  const num = (key: string, fallback = 0) => {
    const val = Number(obj[key]);
    return Number.isFinite(val) && val >= 0 ? val : fallback;
  };
  const topTables = Array.isArray(obj.topTables)
    ? obj.topTables
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
        .map((item) => ({
          table: String(item.table ?? ""),
          bytes: Math.max(0, Number(item.bytes) || 0),
          rows: Math.max(0, Number(item.rows) || 0),
        }))
        .filter((item) => item.table.length > 0)
    : [];

  return {
    whatsappMediaBytes: num("whatsappMediaBytes"),
    knowledgeBaseBytes: num("knowledgeBaseBytes"),
    mailboxFilesBytes: num("mailboxFilesBytes"),
    documentUploadsBytes: num("documentUploadsBytes"),
    brandingLogoBytes: num("brandingLogoBytes"),
    databaseRecordsBytes: num("databaseRecordsBytes", base.databaseRecordsBytes),
    pdfCacheBytes: num("pdfCacheBytes"),
    topTables,
  };
}
