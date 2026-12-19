"use client";

import { useSyncExternalStore } from "react";

export type ErpAssistantChrome = {
  allowed: boolean;
  expanded: boolean;
  toggle: () => void;
  askQuestion: (question: string) => void;
};

let chrome: ErpAssistantChrome | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

export function setErpAssistantChrome(next: ErpAssistantChrome | null) {
  if (
    chrome?.allowed === next?.allowed &&
    chrome?.expanded === next?.expanded &&
    chrome?.toggle === next?.toggle &&
    chrome?.askQuestion === next?.askQuestion
  ) {
    return;
  }
  chrome = next;
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useErpAssistantChrome() {
  return useSyncExternalStore(subscribe, () => chrome, () => null);
}
