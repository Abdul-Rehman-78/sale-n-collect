"use client";

import { useCallback, useEffect, useState } from "react";
import { listNotOnWhatsAppNumbers } from "@/actions/whatsapp-unreachable";
import { parsePkMobile } from "@/lib/phone-pk";

const TTL_MS = 60_000;
let cache: { at: number; promise: Promise<Set<string>> } | null = null;

function loadNumbers(): Promise<Set<string>> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.promise;
  const promise = listNotOnWhatsAppNumbers()
    .then((rows) => new Set(rows))
    .catch(() => {
      cache = null;
      return new Set<string>();
    });
  cache = { at: Date.now(), promise };
  return promise;
}

/** Digits-only WhatsApp id for a phone as typed or stored, or "" when it is not a valid mobile. */
export function whatsAppDigits(phone: string | null | undefined): string {
  const parsed = parsePkMobile(phone);
  return parsed.ok && !parsed.blank ? parsed.e164.replace(/\D/g, "") : "";
}

/**
 * Returns a checker for "Meta already reported this number as not on WhatsApp". Warning only: callers must keep
 * sending enabled, since a number can join WhatsApp later.
 */
export function useNotOnWhatsApp(enabled = true): (phone: string | null | undefined) => boolean {
  const [numbers, setNumbers] = useState<Set<string> | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    void loadNumbers().then((set) => { if (live) setNumbers(set); });
    return () => { live = false; };
  }, [enabled]);
  return useCallback((phone) => {
    if (!numbers || numbers.size === 0) return false;
    const digits = whatsAppDigits(phone);
    return digits !== "" && numbers.has(digits);
  }, [numbers]);
}
