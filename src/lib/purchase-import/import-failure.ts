const UNSAFE_IMPORT_ERROR = /bearer\s|api[_-]?key|sk-|postgres|password|stack trace|duplicate key|violates|syntax error|\bat\s+\S+\s+\(/i;

export function importFailureMessage(error: unknown) {
  const raw = error instanceof Error ? error.message : "Import failed";
  if (raw.includes("import_link_failed")) return "This file could not be linked to a new draft. Refresh and try again.";
  if (raw && raw.length <= 400 && !UNSAFE_IMPORT_ERROR.test(raw)) return raw;
  const id = crypto.randomUUID().slice(0, 8);
  console.error(`[import ${id}]`, raw);
  return `Import failed (${id}). Try again.`;
}

export function rethrowImportFailure(error: unknown): never {
  const message = importFailureMessage(error);
  if (error instanceof Error && error.message === message) throw error;
  throw new Error(message);
}
