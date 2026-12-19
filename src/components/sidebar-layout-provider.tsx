"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { saveSidebarLayout } from "@/actions/sidebar-layout";
import { moveId, sanitizeSidebarLayout, type SidebarLayout } from "@/lib/sidebar-layout";

type SaveResult = { ok: true } | { ok: false; message: string };

type SidebarLayoutContextValue = {
  /** Layout the user last saved (empty means the default order). */
  saved: SidebarLayout;
  /** Working copy while editing. */
  draft: SidebarLayout;
  editing: boolean;
  /** What the sidebar shows right now: the draft while editing, otherwise the saved layout. */
  activeLayout: SidebarLayout;
  hasUnsaved: boolean;
  saving: boolean;
  startEditing: () => void;
  /** Throw away the draft and leave edit mode. */
  cancel: () => void;
  /** Reset the draft to the default order. Nothing is saved until Save layout. */
  resetDraft: () => void;
  save: () => Promise<SaveResult>;
  /** Move an item among its siblings. `ids` is the current sibling order as displayed. */
  moveSibling: (args: {
    parentId: string | null;
    ids: string[];
    fromId: string;
    targetId: string;
    placeAfter: boolean;
  }) => void;
};

const SidebarLayoutContext = createContext<SidebarLayoutContextValue | null>(null);

function layoutsEqual(a: SidebarLayout, b: SidebarLayout): boolean {
  return JSON.stringify(sanitizeSidebarLayout(a)) === JSON.stringify(sanitizeSidebarLayout(b));
}

export function SidebarLayoutProvider({
  initialLayout,
  children,
}: {
  initialLayout: SidebarLayout;
  children: ReactNode;
}) {
  const [saved, setSaved] = useState<SidebarLayout>(initialLayout);
  const [draft, setDraft] = useState<SidebarLayout>(initialLayout);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);

  const startEditing = useCallback(() => {
    setDraft(saved);
    setEditing(true);
  }, [saved]);

  const cancel = useCallback(() => {
    setDraft(saved);
    setEditing(false);
  }, [saved]);

  const resetDraft = useCallback(() => setDraft({}), []);

  const save = useCallback(async (): Promise<SaveResult> => {
    setSaving(true);
    try {
      const next = sanitizeSidebarLayout(draft);
      const result = await saveSidebarLayout(next);
      if (!result.ok) return result;
      setSaved(next);
      setDraft(next);
      setEditing(false);
      return { ok: true };
    } catch {
      return { ok: false, message: "Could not save the sidebar layout. Try again." };
    } finally {
      setSaving(false);
    }
  }, [draft]);

  const moveSibling = useCallback(
    ({ parentId, ids, fromId, targetId, placeAfter }: {
      parentId: string | null;
      ids: string[];
      fromId: string;
      targetId: string;
      placeAfter: boolean;
    }) => {
      const nextIds = moveId(ids, fromId, targetId, placeAfter);
      if (nextIds === ids) return;
      setDraft((current) => {
        if (parentId === null) {
          // `ids` is one section. Keep the saved order of the other sections.
          const others = (current.order ?? []).filter((id) => !nextIds.includes(id));
          return { ...current, order: [...others, ...nextIds] };
        }
        return { ...current, children: { ...(current.children ?? {}), [parentId]: nextIds } };
      });
    },
    []
  );

  const value = useMemo<SidebarLayoutContextValue>(
    () => ({
      saved,
      draft,
      editing,
      activeLayout: editing ? draft : saved,
      hasUnsaved: editing && !layoutsEqual(draft, saved),
      saving,
      startEditing,
      cancel,
      resetDraft,
      save,
      moveSibling,
    }),
    [saved, draft, editing, saving, startEditing, cancel, resetDraft, save, moveSibling]
  );

  return <SidebarLayoutContext.Provider value={value}>{children}</SidebarLayoutContext.Provider>;
}

/** Null outside the provider (e.g. the platform console), where the sidebar is not editable. */
export function useSidebarLayoutOptional(): SidebarLayoutContextValue | null {
  return useContext(SidebarLayoutContext);
}
