import type { MemoryStore } from "@/lib/collections/whatsapp-billing/testing/memory-db";
import type * as Service from "@/lib/collections/whatsapp-billing/service";

export type WabOracleContext = {
  memory: MemoryStore;
  service: typeof Service;
};

let active: WabOracleContext | null = null;

export function setWabOracleContext(ctx: WabOracleContext) {
  active = ctx;
}

export function clearWabOracleContext() {
  active = null;
}

export function wabCtx(): WabOracleContext {
  if (!active) throw new Error("WAB oracle context not initialized — import wab-matrix-full.test.ts mocks first.");
  return active;
}
