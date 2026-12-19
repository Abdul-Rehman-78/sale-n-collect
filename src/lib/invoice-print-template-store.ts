import {
  clearAppSetting,
  getAppSetting,
  INVOICE_DEFAULT_PRINT_TEMPLATE_KEY,
  INVOICE_DOC_PRINT_TEMPLATES_KEY,
  setAppSetting,
} from "@/lib/app-settings";

export async function getDefaultPrintTemplateId(): Promise<string | null> {
  const raw = await getAppSetting(INVOICE_DEFAULT_PRINT_TEMPLATE_KEY);
  return raw?.trim() || null;
}

export async function setDefaultPrintTemplateId(templateId: string | null) {
  if (templateId) {
    await setAppSetting(INVOICE_DEFAULT_PRINT_TEMPLATE_KEY, templateId);
  } else {
    await clearAppSetting(INVOICE_DEFAULT_PRINT_TEMPLATE_KEY);
  }
}

async function readDocumentPrintTemplateMap(): Promise<Record<string, string>> {
  const raw = await getAppSetting(INVOICE_DOC_PRINT_TEMPLATES_KEY);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, string>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export async function getDocumentPrintTemplateId(documentId: string): Promise<string | null> {
  const map = await readDocumentPrintTemplateMap();
  return map[documentId]?.trim() || null;
}

export async function setDocumentPrintTemplateId(documentId: string, templateId: string | null) {
  const map = await readDocumentPrintTemplateMap();
  const prev = map[documentId]?.trim() || null;
  const next = templateId?.trim() || null;
  if (prev === next) return;
  if (next) map[documentId] = next;
  else delete map[documentId];
  await setAppSetting(INVOICE_DOC_PRINT_TEMPLATES_KEY, JSON.stringify(map));
}

export async function resolvePrintTemplateId(documentId?: string | null): Promise<string | null> {
  if (documentId) {
    const docTemplate = await getDocumentPrintTemplateId(documentId);
    if (docTemplate) return docTemplate;
  }
  return getDefaultPrintTemplateId();
}

/** Per-document override template names only (empty when using global default). */
export async function loadPrintTemplateNamesByDocumentId(
  documentIds: string[],
  formatNameById: Map<string, string>,
): Promise<Map<string, string>> {
  const map = await readDocumentPrintTemplateMap();
  const names = new Map<string, string>();
  for (const documentId of documentIds) {
    const templateId = map[documentId]?.trim();
    if (!templateId) continue;
    const name = formatNameById.get(templateId);
    if (name) names.set(documentId, name);
  }
  return names;
}
