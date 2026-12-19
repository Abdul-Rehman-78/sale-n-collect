"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { saveSidebarPins } from "@/actions/sidebar-pins";
import { parsePins, SIDEBAR_PINS_MAX } from "@/lib/sidebar-pins-settings";

/** Browser-only pins from before pins were saved to the database. Moved over once, then removed. */
const LEGACY_KEY_PREFIX = "jadeedx-sidebar-pins";

/**
 * Pinned sidebar links. The list starts from the server value the layout already loaded (no extra request).
 * A toggle updates the UI at once; the save runs in the background, one request at a time, and sends the
 * latest list. If a save fails, the list goes back to the last value the server confirmed.
 */
export function useSidebarPins(userId: string, initialPins: string[] = []) {
  const [pins, setPins] = useState(initialPins);
  const pinsRef = useRef(pins);
  const confirmedRef = useRef(initialPins);
  const chainRef = useRef<Promise<void>>(Promise.resolve());
  const migratedRef = useRef(false);

  const persist = useCallback(() => {
    chainRef.current = chainRef.current.then(async () => {
      const next = pinsRef.current;
      const result = await saveSidebarPins(next).catch(() => ({ ok: false as const, message: "" }));
      if (result.ok) {
        confirmedRef.current = next;
      } else {
        pinsRef.current = confirmedRef.current;
        setPins(confirmedRef.current);
      }
    });
  }, []);

  useEffect(() => {
    if (migratedRef.current) return;
    migratedRef.current = true;
    if (initialPins.length) return;
    try {
      const key = `${LEGACY_KEY_PREFIX}:${userId}`;
      const legacy = parsePins(localStorage.getItem(key));
      if (!legacy.length) return;
      localStorage.removeItem(key);
      pinsRef.current = legacy;
      setPins(legacy);
      persist();
    } catch {
      // Storage can be blocked; the server value stays in use.
    }
  }, [userId, initialPins, persist]);

  const toggle = useCallback(
    (href: string) => {
      const current = pinsRef.current;
      const next = current.includes(href)
        ? current.filter((entry) => entry !== href)
        : [...current, href].slice(-SIDEBAR_PINS_MAX);
      pinsRef.current = next;
      setPins(next);
      persist();
    },
    [persist],
  );

  return { pins, toggle };
}
