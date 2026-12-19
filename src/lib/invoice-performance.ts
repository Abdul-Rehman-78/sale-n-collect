/** Development-only wall-clock timings; labels must never include document or tenant data. */
export async function measureInvoiceStage<T>(stage: string, work: () => Promise<T>): Promise<T> {
  if (process.env.NODE_ENV !== "development") return work();
  const started = performance.now();
  try {
    return await work();
  } finally {
    console.debug(`[invoice timing] ${stage}: ${Math.round(performance.now() - started)}ms`);
  }
}

const EDITOR_START = "invoice-editor-open-start";

export function markInvoiceEditorOpening() {
  if (process.env.NODE_ENV === "development") performance.mark(EDITOR_START);
}

export function logInvoiceEditorOpened() {
  if (process.env.NODE_ENV !== "development") return;
  const marks = performance.getEntriesByName(EDITOR_START, "mark");
  const start = marks[marks.length - 1];
  if (!start) return;
  console.debug(`[invoice timing] editor visible: ${Math.round(performance.now() - start.startTime)}ms`);
  performance.clearMarks(EDITOR_START);
}
