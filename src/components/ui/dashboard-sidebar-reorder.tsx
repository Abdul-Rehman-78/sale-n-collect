"use client";

import { useRef, useState, type DragEvent } from "react";
import { ChevronDown, ChevronUp, GripVertical } from "lucide-react";
import { useI18n } from "@/components/language-provider";
import { useSidebarLayoutOptional } from "@/components/sidebar-layout-provider";
import type { MessageKey } from "@/lib/i18n/message-keys";
import type { NavGroupData, NavItemData } from "@/lib/nav-types";
import { cn } from "@/lib/utils";

/** Top-level modules only move inside their own section, so each section gets its own drag scope. */
const SECTION_SCOPE = "__section:";

type MoveArgs = {
  parentId: string | null;
  ids: string[];
  fromId: string;
  targetId: string;
  placeAfter: boolean;
};

type DragInfo = { id: string; parentId: string | null };
type DropInfo = { id: string; parentId: string | null; placeAfter: boolean };

/** Distance from the top or bottom of the list where a drag starts scrolling it. */
const EDGE_SCROLL_ZONE = 56;
const EDGE_SCROLL_STEP = 10;

/**
 * Edit-mode version of the sidebar menu. Modules show collapsed; clicking one
 * opens its features. Modules and features can be dragged among their siblings
 * or moved with the arrow buttons. Dragging near the top or bottom scrolls the
 * list, so long menus can be reordered end to end.
 */
export function SidebarReorderList({
  groups,
  onMove,
}: {
  groups: NavGroupData[];
  onMove: (args: MoveArgs) => void;
}) {
  const { t } = useI18n();
  const layout = useSidebarLayoutOptional();
  const [error, setError] = useState<string | null>(null);
  const [drag, setDrag] = useState<DragInfo | null>(null);
  const [drop, setDrop] = useState<DropInfo | null>(null);
  const [openIds, setOpenIds] = useState<Set<string>>(() => new Set());
  const listRef = useRef<HTMLDivElement>(null);

  function toggleOpen(id: string) {
    setOpenIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function emitMove(args: Omit<MoveArgs, "parentId"> & { parentId: string | null }) {
    onMove({ ...args, parentId: args.parentId?.startsWith(SECTION_SCOPE) ? null : args.parentId });
  }

  function handleListDragOver(event: DragEvent<HTMLDivElement>) {
    if (!drag) return;
    const list = listRef.current;
    if (!list) return;
    const rect = list.getBoundingClientRect();
    if (event.clientY < rect.top + EDGE_SCROLL_ZONE) list.scrollTop -= EDGE_SCROLL_STEP;
    else if (event.clientY > rect.bottom - EDGE_SCROLL_ZONE) list.scrollTop += EDGE_SCROLL_STEP;
  }

  function handleRowDragOver(event: DragEvent<HTMLDivElement>, id: string, parentId: string | null) {
    if (!drag || drag.id === id) return;
    if (drag.parentId !== parentId) {
      if (drop) setDrop(null);
      return;
    }
    event.preventDefault();
    const rect = event.currentTarget.getBoundingClientRect();
    const placeAfter = event.clientY > rect.top + rect.height / 2;
    setDrop({ id, parentId, placeAfter });
  }

  function handleRowDrop(event: DragEvent<HTMLDivElement>, siblingIds: string[], parentId: string | null) {
    if (!drag || drag.parentId !== parentId || !drop || drop.parentId !== parentId) return;
    event.preventDefault();
    emitMove({ parentId, ids: siblingIds, fromId: drag.id, targetId: drop.id, placeAfter: drop.placeAfter });
    setDrag(null);
    setDrop(null);
  }

  function clearDrag() {
    setDrag(null);
    setDrop(null);
  }

  function renderRow(
    item: NavItemData,
    index: number,
    siblingIds: string[],
    parentId: string | null
  ) {
    const isDropTarget = drop?.id === item.id && drop.parentId === parentId;
    const isDragging = drag?.id === item.id;
    const isModule = parentId === null || parentId.startsWith(SECTION_SCOPE);
    const hasChildren = !!item.children?.length;
    const isOpen = openIds.has(item.id);
    const Icon = item.icon;

    return (
      <div key={item.id} className="relative min-w-0">
        {isDropTarget ? (
          <span
            aria-hidden
            className={cn(
              "pointer-events-none absolute inset-x-2 z-10 h-0.5 rounded-full bg-[var(--color-forest)]",
              drop?.placeAfter ? "-bottom-1" : "-top-1"
            )}
          />
        ) : null}
        <div
          draggable
          onDragStart={(event) => {
            event.dataTransfer.effectAllowed = "move";
            event.dataTransfer.setData("text/plain", item.id);
            setDrag({ id: item.id, parentId });
          }}
          onDragOver={(event) => handleRowDragOver(event, item.id, parentId)}
          onDrop={(event) => handleRowDrop(event, siblingIds, parentId)}
          onDragEnd={clearDrag}
          className={cn(
            "flex h-11 w-full min-w-0 cursor-grab select-none items-center gap-1.5 rounded-[12px] border border-[var(--color-border-subtle)] bg-card ps-2 pe-1 text-[var(--color-ink)] active:cursor-grabbing",
            !isModule && "h-10 text-sm",
            isDragging && "opacity-40"
          )}
        >
          <GripVertical className="size-4 shrink-0 text-[var(--color-muted-on-field)]" strokeWidth={1.65} aria-hidden />
          {hasChildren ? (
            <button
              type="button"
              onClick={() => toggleOpen(item.id)}
              aria-expanded={isOpen}
              aria-label={`${isOpen ? "Hide" : "Show"} ${item.title} features`}
              className="flex min-w-0 flex-1 items-center gap-2 rounded-[8px] py-1 text-start"
            >
              <Icon className="size-4 shrink-0 text-[var(--color-ink)]/80" strokeWidth={1.65} aria-hidden />
              <span className={cn("min-w-0 flex-1 truncate", isModule ? "font-semibold" : "font-medium")}>
                {item.title}
              </span>
              <ChevronDown
                className={cn(
                  "size-4 shrink-0 text-[var(--color-muted-on-field)] transition-transform",
                  !isOpen && "-rotate-90 rtl:rotate-90"
                )}
                strokeWidth={1.65}
                aria-hidden
              />
            </button>
          ) : (
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <Icon className="size-4 shrink-0 text-[var(--color-ink)]/80" strokeWidth={1.65} aria-hidden />
              <span className={cn("min-w-0 flex-1 truncate", isModule ? "font-semibold" : "font-medium")}>
                {item.title}
              </span>
            </div>
          )}
          <span className="flex shrink-0 flex-col">
            <button
              type="button"
              disabled={index === 0}
              onClick={() => emitMove({ parentId, ids: siblingIds, fromId: item.id, targetId: siblingIds[index - 1], placeAfter: false })}
              aria-label={`Move ${item.title} up`}
              className="flex size-4 items-center justify-center rounded text-[var(--color-muted-on-field)] hover:text-[var(--color-ink)] disabled:opacity-25"
            >
              <ChevronUp className="size-3.5" strokeWidth={1.8} aria-hidden />
            </button>
            <button
              type="button"
              disabled={index === siblingIds.length - 1}
              onClick={() => emitMove({ parentId, ids: siblingIds, fromId: item.id, targetId: siblingIds[index + 1], placeAfter: true })}
              aria-label={`Move ${item.title} down`}
              className="flex size-4 items-center justify-center rounded text-[var(--color-muted-on-field)] hover:text-[var(--color-ink)] disabled:opacity-25"
            >
              <ChevronDown className="size-3.5" strokeWidth={1.8} aria-hidden />
            </button>
          </span>
        </div>
        {hasChildren && isOpen ? (
          <div className="mt-1 flex min-w-0 flex-col gap-1 ps-4">
            {item.children!.map((child, childIndex) =>
              renderRow(child, childIndex, item.children!.map((c) => c.id), item.id)
            )}
          </div>
        ) : null}
      </div>
    );
  }

  async function handleSave() {
    if (!layout) return;
    setError(null);
    const result = await layout.save();
    if (!result.ok) setError(result.message);
  }

  const buttonBase =
    "inline-flex h-9 flex-1 items-center justify-center rounded-[12px] px-3 text-[13px] font-semibold disabled:opacity-50";

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {layout ? (
        <div className="mb-2 mt-1 rounded-[16px] border border-[var(--color-border-subtle)] bg-[var(--color-field)] p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold text-[var(--color-ink)]">Reorder sidebar</p>
            {layout.hasUnsaved ? (
              <span className="rounded-full bg-[var(--color-warning-tint)] px-2 py-0.5 text-[11px] font-semibold text-[var(--color-warning-ink)]">
                Unsaved
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-xs leading-snug text-[var(--color-muted-on-field)]">
            Drag, or use the arrows. Modules stay in their section.
          </p>
          {error ? (
            <p role="alert" className="mt-2 text-xs text-destructive">
              {error}
            </p>
          ) : null}
          <div className="mt-2.5 flex gap-1.5">
            <button type="button" className={cn(buttonBase, "border border-[var(--color-border-subtle)] bg-card text-[var(--color-ink)]")} onClick={layout.cancel} disabled={layout.saving}>
              Cancel
            </button>
            <button type="button" className={cn(buttonBase, "border border-[var(--color-border-subtle)] bg-card text-[var(--color-ink)]")} onClick={layout.resetDraft} disabled={layout.saving}>
              Reset
            </button>
            <button type="button" className={cn(buttonBase, "bg-[var(--color-forest)] text-white")} onClick={handleSave} disabled={!layout.hasUnsaved || layout.saving}>
              {layout.saving ? "Saving…" : "Save"}
            </button>
          </div>
        </div>
      ) : null}
      <div
        ref={listRef}
        onDragOver={handleListDragOver}
        className="scrollbar-hide flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto overscroll-contain pb-3"
        role="list"
        aria-label="Sidebar menu order"
      >
        {groups.map((group, groupIndex) => {
          const scope = `${SECTION_SCOPE}${groupIndex}`;
          const ids = group.items.map((item) => item.id);
          return (
            <div key={groupIndex} className="flex min-w-0 flex-col gap-1.5">
              {group.headingId ? (
                <p className="px-1 pt-2 text-[11px] font-semibold uppercase leading-4 tracking-[0.07em] text-[var(--color-muted-on-field)]">
                  {t(`sidebar.section.${group.headingId}` as MessageKey)}
                </p>
              ) : null}
              {group.items.map((item, index) => (
                <div key={item.id} role="listitem" className="min-w-0">
                  {renderRow(item, index, ids, scope)}
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
