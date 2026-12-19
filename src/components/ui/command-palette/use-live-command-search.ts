"use client";

import { useEffect, useState } from "react";
import {
  emptyCommandSearchResponse,
  type CommandSearchMode,
  type CommandSearchResponse,
  type CommandSearchScope,
} from "@/lib/command-search-types";

const CACHE_TTL_MS = 45_000;
const CACHE_MAX = 30;
const DEBOUNCE_MS = 180;

const clientCache = new Map<string, { expiresAt: number; data: CommandSearchResponse }>();

function readCache(key: string): CommandSearchResponse | null {
  const hit = clientCache.get(key);
  if (!hit) return null;
  if (hit.expiresAt <= Date.now()) {
    clientCache.delete(key);
    return null;
  }
  clientCache.delete(key);
  clientCache.set(key, hit);
  return hit.data;
}

function writeCache(key: string, data: CommandSearchResponse) {
  clientCache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, data });
  while (clientCache.size > CACHE_MAX) {
    const oldest = clientCache.keys().next().value;
    if (!oldest) break;
    clientCache.delete(oldest);
  }
}

export function shouldFetchLiveSearch(cleanQuery: string, scope: CommandSearchScope): boolean {
  if (cleanQuery.length < 2) return false;
  return scope !== "pages" && scope !== "actions" && scope !== "ai";
}

export function useLiveCommandSearch({
  open,
  query,
  scope,
  mode,
  cacheScope,
}: {
  open: boolean;
  query: string;
  scope: CommandSearchScope;
  mode: CommandSearchMode;
  cacheScope: string;
}) {
  const clean = query.trim();
  const eligible = open && shouldFetchLiveSearch(clean, scope);
  const cacheKey = `${cacheScope}:${mode}:${scope}:${clean.toLowerCase()}`;

  const [state, setState] = useState<{ key: string; data: CommandSearchResponse }>(() => ({
    key: "",
    data: emptyCommandSearchResponse(),
  }));
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!eligible) {
      setLoading(false);
      if (!open || clean.length < 2) {
        setState({ key: "", data: emptyCommandSearchResponse() });
      }
      return;
    }

    const cached = readCache(cacheKey);
    if (cached) {
      setState({ key: cacheKey, data: cached });
      setLoading(false);
      return;
    }

    setLoading(true);
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({
          q: clean,
          scope,
          mode,
        });
        const response = await fetch(`/api/workspace/command-search?${params.toString()}`, {
          signal: controller.signal,
          cache: "no-store",
        });
        if (!response.ok) {
          if (!controller.signal.aborted) {
            setState({ key: cacheKey, data: emptyCommandSearchResponse(clean) });
            setLoading(false);
          }
          return;
        }
        const payload = (await response.json()) as CommandSearchResponse;
        if (controller.signal.aborted) return;
        writeCache(cacheKey, payload);
        setState({ key: cacheKey, data: payload });
        setLoading(false);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (!controller.signal.aborted) {
          setState({ key: cacheKey, data: emptyCommandSearchResponse(clean) });
          setLoading(false);
        }
      }
    }, DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [eligible, cacheKey, clean, scope, mode, open]);

  return {
    data: eligible && state.key === cacheKey ? state.data : emptyCommandSearchResponse(clean),
    loading: eligible && loading,
  };
}
