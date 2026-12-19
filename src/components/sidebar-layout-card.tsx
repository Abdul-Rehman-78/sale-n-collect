"use client";

import { useState } from "react";
import { useSidebarLayoutOptional } from "@/components/sidebar-layout-provider";
import { cn } from "@/lib/utils";

const secondaryButton =
  "inline-flex h-11 min-w-[7.5rem] items-center justify-center rounded-[14px] border border-[var(--color-border-subtle)] bg-card px-5 text-sm font-semibold text-[var(--color-ink)] hover:bg-[var(--color-field)] disabled:opacity-50";
const primaryButton =
  "inline-flex h-11 min-w-[9rem] items-center justify-center rounded-[14px] bg-[var(--color-forest)] px-5 text-sm font-semibold text-white disabled:opacity-50";

/** Profile card that starts sidebar reordering and holds Save, Cancel and Reset. */
export function SidebarLayoutCard() {
  const layout = useSidebarLayoutOptional();
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!layout) return null;

  async function handleSave() {
    if (!layout) return;
    setError(null);
    setMessage(null);
    const result = await layout.save();
    if (result.ok) setMessage("Sidebar layout saved.");
    else setError(result.message);
  }

  function handleCancel() {
    if (!layout) return;
    setMessage(null);
    setError(null);
    layout.cancel();
  }

  return (
    <section
      aria-labelledby="sidebar-layout-title"
      className="rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="sidebar-layout-title" className="text-lg font-semibold text-[var(--color-ink)]">
          Sidebar layout
        </h2>
        {layout.hasUnsaved ? (
          <span className="rounded-full bg-[#FBF1D6] px-3 py-1 text-xs font-semibold text-[#7a5a00]">
            Unsaved changes
          </span>
        ) : null}
      </div>

      <p className="mt-1.5 text-sm leading-snug text-[var(--color-muted-on-field)]">
        Reorder modules within their section, and features within a module. You can drag, or use the arrows in the sidebar, and save from either place. Saved to your account.
      </p>

      {error ? (
        <p role="alert" className="mt-3 text-sm text-[var(--color-danger,#b42318)]">
          {error}
        </p>
      ) : null}
      {message && !layout.editing ? (
        <p role="status" className="mt-3 text-sm text-[var(--color-ink)]">
          {message}
        </p>
      ) : null}

      <div className="mt-4 flex flex-wrap justify-end gap-2">
        {layout.editing ? (
          <>
            <button type="button" className={secondaryButton} onClick={layout.resetDraft} disabled={layout.saving}>
              Reset
            </button>
            <button type="button" className={secondaryButton} onClick={handleCancel} disabled={layout.saving}>
              Cancel
            </button>
            <button
              type="button"
              className={cn(primaryButton)}
              onClick={handleSave}
              disabled={!layout.hasUnsaved || layout.saving}
            >
              {layout.saving ? "Saving…" : "Save layout"}
            </button>
          </>
        ) : (
          <button
            type="button"
            className={primaryButton}
            onClick={() => {
              setMessage(null);
              layout.startEditing();
            }}
          >
            Edit sidebar order
          </button>
        )}
      </div>
    </section>
  );
}
