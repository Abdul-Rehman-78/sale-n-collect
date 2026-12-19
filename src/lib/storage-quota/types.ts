export type StorageLimitMode = "plan" | "unlimited" | "custom";

export type StorageEnforcementMode = "block_uploads" | "warn_only";

export type StorageLevel = "ok" | "warning" | "critical" | "full";

export type StorageCategoryKey =
  | "whatsappMediaBytes"
  | "knowledgeBaseBytes"
  | "mailboxFilesBytes"
  | "documentUploadsBytes"
  | "brandingLogoBytes"
  | "pdfCacheBytes";

export type StorageTopTable = {
  table: string;
  bytes: number;
  rows: number;
};

export type CompanyStorageBreakdown = {
  whatsappMediaBytes: number;
  knowledgeBaseBytes: number;
  mailboxFilesBytes: number;
  documentUploadsBytes: number;
  brandingLogoBytes: number;
  databaseRecordsBytes: number;
  pdfCacheBytes: number;
  topTables: StorageTopTable[];
};

export type CompanyStorageSummary = {
  tenantId: string;
  fileBytes: number;
  dbBytes: number;
  cacheBytes: number;
  totalBytes: number;
  fileCount: number;
  dbRowCount: number;
  breakdown: CompanyStorageBreakdown;
  planName: string | null;
  planLimitMb: number | null;
  overrideMode: StorageLimitMode;
  overrideLimitMb: number | null;
  enforcement: StorageEnforcementMode;
  effectiveLimitMb: number | null;
  effectiveLimitBytes: number | null;
  limitSource: "plan" | "override" | "unlimited";
  level: StorageLevel;
  percentUsed: number | null;
  remainingBytes: number | null;
  computedAt: string | null;
  updatedAt: string | null;
};

export type StorageAllowanceResult =
  | { ok: true }
  | { ok: false; message: string; summary: CompanyStorageSummary };
