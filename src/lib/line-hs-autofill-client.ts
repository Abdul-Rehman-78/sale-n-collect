import { lookupHsCodeForItemName, lookupHsCodesForItemNames } from "@/actions/fbr-hs-lookup";
import { normalizeFbrHsCode } from "@/lib/fbr-scenario-line";

type LineSlice = { description: string; hsCode: string };

export function createLineHsAutofill<T extends LineSlice>(deps: {
  getLine: (clientId: string) => T | undefined;
  updateLine: (clientId: string, patch: Partial<T>) => void;
  hsManual: { current: Set<string> };
  setLineLoading?: (clientId: string, loading: boolean) => void;
  getAllClientIds?: () => string[];
}) {
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const hsStale = new Set<string>();
  let generation = 0;

  function setLoading(clientId: string, loading: boolean) {
    deps.setLineLoading?.(clientId, loading);
  }

  function shouldLookup(clientId: string) {
    if (deps.hsManual.current.has(clientId)) return false;
    const line = deps.getLine(clientId);
    if (!line) return false;
    const name = line.description.trim();
    return name.length >= 3 && !line.hsCode.trim();
  }

  function markManual(clientId: string) {
    deps.hsManual.current.add(clientId);
    hsStale.delete(clientId);
    setLoading(clientId, false);
    const timer = timers.get(clientId);
    if (timer) {
      clearTimeout(timer);
      timers.delete(clientId);
    }
  }

  function clearStale(clientId: string) {
    hsStale.delete(clientId);
  }

  /** The item name changed after an HS code was already on the line. */
  function noteDescriptionChange(clientId: string) {
    if (deps.hsManual.current.has(clientId)) return;
    const line = deps.getLine(clientId);
    if (line?.hsCode.trim()) hsStale.add(clientId);
  }

  function schedule(clientId: string, delayMs = 450) {
    if (!shouldLookup(clientId)) return;
    setLoading(clientId, true);
    const existing = timers.get(clientId);
    if (existing) clearTimeout(existing);
    timers.set(
      clientId,
      setTimeout(() => {
        timers.delete(clientId);
        void run(clientId);
      }, delayMs),
    );
  }

  async function run(clientId: string) {
    const started = generation;
    if (deps.hsManual.current.has(clientId)) {
      setLoading(clientId, false);
      return;
    }
    const line = deps.getLine(clientId);
    if (!line) {
      setLoading(clientId, false);
      return;
    }
    const name = line.description.trim();
    if (name.length < 3 || line.hsCode.trim()) {
      setLoading(clientId, false);
      return;
    }

    setLoading(clientId, true);
    try {
      const result = await lookupHsCodeForItemName(name);
      if (started !== generation || !result?.hsCode || deps.hsManual.current.has(clientId)) return;

      const latest = deps.getLine(clientId);
      if (!latest || latest.description.trim() !== name || latest.hsCode.trim()) return;
      deps.updateLine(clientId, { hsCode: result.hsCode } as Partial<T>);
      hsStale.delete(clientId);
    } catch {
      /* lookup is best-effort; user can enter HS manually */
    } finally {
      if (started === generation) setLoading(clientId, false);
    }
  }

  function runImmediate(clientId: string) {
    void run(clientId);
  }

  async function reconcile(clientId: string, lookup = lookupHsCodeForItemName) {
    const started = generation;
    if (deps.hsManual.current.has(clientId)) return;
    const line = deps.getLine(clientId);
    if (!line) return;
    const name = line.description.trim();
    if (name.length < 3) return;
    const stale = hsStale.has(clientId);
    if (line.hsCode.trim() && !stale) return;

    setLoading(clientId, true);
    try {
      const result = await lookup(name);
      if (started !== generation || !result?.hsCode || deps.hsManual.current.has(clientId)) return;
      const latest = deps.getLine(clientId);
      if (!latest || latest.description.trim() !== name) return;
      if (latest.hsCode.trim() && !hsStale.has(clientId)) return;
      const current = normalizeFbrHsCode(latest.hsCode);
      const next = normalizeFbrHsCode(result.hsCode);
      if (!next || current === next) {
        hsStale.delete(clientId);
        return;
      }
      deps.updateLine(clientId, { hsCode: result.hsCode } as Partial<T>);
      hsStale.delete(clientId);
    } catch {
      /* best-effort */
    } finally {
      if (started === generation) setLoading(clientId, false);
    }
  }

  async function reconcileAll() {
    const ids = deps.getAllClientIds?.() ?? [];
    const names = [...new Set(ids.flatMap((id) => {
      const line = deps.getLine(id);
      const name = line?.description.trim() ?? "";
      return !deps.hsManual.current.has(id) && name.length >= 3 && line && (!line.hsCode.trim() || hsStale.has(id)) ? [name] : [];
    }))];
    const results = new Map<string, Promise<{ hsCode: string } | null>>();
    for (let offset = 0; offset < names.length; offset += 100) {
      const batch = names.slice(offset, offset + 100);
      const pending = lookupHsCodesForItemNames(batch);
      batch.forEach((name, index) => results.set(name, pending.then((rows) => rows[index] ?? null)));
    }
    await Promise.all(ids.map((id) => reconcile(id, (name) => results.get(name) ?? lookupHsCodeForItemName(name))));
  }

  function cancelAll() {
    generation += 1;
    for (const timer of timers.values()) clearTimeout(timer);
    timers.clear();
  }

  function clearClient(clientId: string) {
    deps.hsManual.current.delete(clientId);
    hsStale.delete(clientId);
    setLoading(clientId, false);
    const timer = timers.get(clientId);
    if (timer) {
      clearTimeout(timer);
      timers.delete(clientId);
    }
  }

  return { markManual, clearStale, noteDescriptionChange, schedule, runImmediate, reconcile, reconcileAll, cancelAll, clearClient };
}
