"use client";

import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Eye, EyeOff, GripVertical, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { saveBoardLayout } from "@/actions/collection-board-layout";
import { DEFAULT_BOARD_LAYOUT } from "@/lib/collections/board";
import {
  MAX_BOARD_COLUMNS,
  MAX_BOARD_LABEL_LENGTH,
  boardLayoutProblem,
  isBuiltInColumnKey,
  newCustomColumnKey,
  type BoardLayout,
} from "@/lib/collections/board-layout";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ERP_FOREST_ACTION_BTN } from "./receivable-row-actions";

const iconButton = "inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-30 md:size-9";
const handleButton = "inline-flex size-11 shrink-0 cursor-grab touch-none items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing disabled:cursor-default disabled:opacity-30 md:size-9";

type Column = BoardLayout["columns"][number];

/** One column row. The grip is the drag handle; the row slides into its new place with the sortable transition. */
function ColumnRow({ column, index, total, children }: { column: Column; index: number; total: number; children: ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: column.key });
  const style: CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 10 : undefined,
  };
  return (
    <li
      ref={setNodeRef}
      style={style}
      data-column-row
      className={cn(
        "flex items-center gap-1 rounded-2xl border border-border bg-card p-1.5",
        column.hidden && "opacity-60",
        isDragging && "bg-card shadow-lg ring-2 ring-ring/40",
      )}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        aria-label={`Drag ${column.label || "column"} to reorder, position ${index + 1} of ${total}`}
        className={handleButton}
      >
        <GripVertical className="size-4" aria-hidden />
      </button>
      {children}
    </li>
  );
}

export function BoardColumnsEditor({ layout, onClose, onSaved }: {
  layout: BoardLayout;
  onClose: () => void;
  onSaved: (layout: BoardLayout) => void;
}) {
  const [draft, setDraft] = useState<BoardLayout>(layout);
  const [saving, setSaving] = useState(false);
  const inputs = useRef<Record<string, HTMLInputElement | null>>({});
  const focusKey = useRef<string | null>(null);
  const columns = draft.columns;
  const problem = boardLayoutProblem(draft);
  const dirty = JSON.stringify(draft) !== JSON.stringify(layout);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function update(key: string, patch: Partial<Column>) {
    setDraft((state) => ({ ...state, columns: state.columns.map((column) => (column.key === key ? { ...column, ...patch } : column)) }));
  }
  function onDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setDraft((state) => {
      const from = state.columns.findIndex((column) => column.key === active.id);
      const to = state.columns.findIndex((column) => column.key === over.id);
      if (from < 0 || to < 0) return state;
      return { ...state, columns: arrayMove(state.columns, from, to) };
    });
  }
  /** Any column can go. A deleted built-in column is remembered so it does not come back when the layout loads. */
  function deleteColumn(column: Column) {
    setDraft((state) => ({
      columns: state.columns.filter((item) => item.key !== column.key),
      removedBuiltIns: isBuiltInColumnKey(column.key)
        ? [...new Set([...(state.removedBuiltIns ?? []), column.key])]
        : state.removedBuiltIns,
    }));
  }
  function addColumn() {
    if (columns.length >= MAX_BOARD_COLUMNS) { toast.error(`Keep up to ${MAX_BOARD_COLUMNS} columns.`); return; }
    const key = newCustomColumnKey();
    focusKey.current = key;
    setDraft((state) => ({ ...state, columns: [...state.columns, { key, label: "", hidden: false }] }));
    window.setTimeout(() => { inputs.current[key]?.focus(); }, 0);
  }
  async function save() {
    if (problem) { toast.error(problem); return; }
    setSaving(true);
    try {
      const result = await saveBoardLayout(draft);
      if (!result.ok || !result.layout) { toast.error(result.message); return; }
      toast.success(result.message);
      onSaved(result.layout);
    } catch {
      toast.error("Could not save the board columns. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  const renderFields = (column: Column, index: number) => {
    const builtIn = isBuiltInColumnKey(column.key);
    return <>
      <input
        ref={(node) => { inputs.current[column.key] = node; }}
        value={column.label}
        maxLength={MAX_BOARD_LABEL_LENGTH}
        onChange={(event) => update(column.key, { label: event.target.value })}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            if (index === columns.length - 1 && column.label.trim() && columns.length < MAX_BOARD_COLUMNS) addColumn();
          }
        }}
        aria-label={`Column ${index + 1} name`}
        placeholder="Column name"
        className="h-11 min-w-0 flex-1 rounded-xl border border-transparent bg-[var(--color-field)] px-3 text-[15px] font-medium outline-none focus-visible:border-[var(--color-forest)] focus-visible:bg-card focus-visible:ring-4 focus-visible:ring-[color-mix(in_oklab,var(--color-forest)_16%,transparent)]"
      />
      {builtIn ? <span className="hidden shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground sm:inline">Built-in</span> : null}
      <button type="button" aria-label={column.hidden ? `Show ${column.label}` : `Hide ${column.label}`} aria-pressed={column.hidden} title={column.hidden ? "Show on the board" : "Hide from the board"}
        onClick={() => update(column.key, { hidden: !column.hidden })} className={iconButton}>{column.hidden ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}</button>
      <button type="button" aria-label={`Delete ${column.label || "column"}`} title="Delete column"
        onClick={() => deleteColumn(column)} className={cn(iconButton, "hover:text-destructive")}><Trash2 className="size-4" aria-hidden /></button>
    </>;
  };

  const visibleCount = columns.filter((column) => !column.hidden).length;
  const resetLayout = () => setDraft((state) => ({
    columns: DEFAULT_BOARD_LAYOUT.columns.filter((column) => !(state.removedBuiltIns ?? []).includes(column.key)),
    removedBuiltIns: state.removedBuiltIns,
  }));

  return <Dialog open onOpenChange={(next) => { if (!next && !saving) onClose(); }}>
    <DialogContent
      dir="ltr"
      lang="en"
      closeButtonClassName="size-10 rounded-full bg-[var(--color-field)] text-foreground hover:bg-muted max-md:end-4 max-md:top-2.5 md:end-5 md:top-4"
      className="md:[zoom:0.95] flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden rounded-[28px] p-0 shadow-2xl sm:max-w-[min(47.5rem,calc(100vw-2rem))] max-md:top-auto max-md:bottom-0 max-md:left-0 max-md:max-h-[94dvh] max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:rounded-b-none max-md:rounded-t-[28px]"
    >
      <div className="grid min-h-0 flex-1 grid-cols-1 max-md:overflow-y-auto md:grid-cols-[264px_minmax(0,1fr)] md:grid-rows-[auto_minmax(0,1fr)_auto] md:overflow-hidden">
        <header className="flex min-h-11 flex-col justify-center gap-1 px-6 pb-0 pt-4 pe-16 md:col-start-2 md:row-start-1 md:px-8 md:pt-5">
          <span aria-hidden="true" className="mx-auto mb-1 h-1.5 w-10 rounded-full bg-border md:hidden" />
          <DialogTitle className="text-[22px] font-semibold leading-tight tracking-tight">Edit board columns</DialogTitle>
          <DialogDescription className="sr-only">Rename, reorder, hide or delete the columns on the collection board.</DialogDescription>
        </header>

        <aside className="flex flex-col gap-5 bg-[var(--color-forest)] p-[18px] text-[var(--color-on-forest)] max-md:mx-5 max-md:mt-2 max-md:rounded-[22px] md:col-start-1 md:row-span-3 md:row-start-1 md:gap-6 md:p-7">
          <div className="rounded-2xl bg-white/10 px-4 py-3.5">
            <p className="text-[13px] text-white/80">Columns</p>
            <p className="mt-1 text-[28px] font-semibold leading-none tracking-tight tabular-nums">{columns.length}<span className="ms-1.5 text-base font-medium text-white/75">of {MAX_BOARD_COLUMNS}</span></p>
          </div>
          <div className="flex items-center justify-between rounded-2xl bg-white/10 px-4 py-3.5">
            <span className="text-[13.5px] text-white/85">Shown on board</span>
            <span className="text-base font-semibold tabular-nums">{visibleCount}</span>
          </div>
          <p className="text-[13px] leading-relaxed text-white/80 md:mt-auto">Built-in columns keep their rules. Deleting a column moves its cards to the nearest column still shown. Bank statement cards get a “Bank statements” column when first moved.</p>
        </aside>

        <div className="scrollbar-hide flex min-h-0 flex-col gap-3 px-6 py-5 md:col-start-2 md:row-start-2 md:overflow-y-auto md:px-8 md:pb-2 md:pt-6">
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={columns.map((column) => column.key)} strategy={verticalListSortingStrategy}>
              <ul className="space-y-2">
                {columns.map((column, index) => (
                  <ColumnRow key={column.key} column={column} index={index} total={columns.length}>{renderFields(column, index)}</ColumnRow>
                ))}
              </ul>
            </SortableContext>
          </DndContext>
          <button type="button" disabled={saving || columns.length >= MAX_BOARD_COLUMNS} onClick={addColumn} className="inline-flex min-h-11 w-fit items-center gap-2 rounded-lg text-sm font-semibold text-[var(--color-forest)] hover:underline disabled:pointer-events-none disabled:opacity-45 dark:text-[var(--color-lime)]"><Plus className="size-[18px]" strokeWidth={2} aria-hidden />Add column</button>
          {problem ? <p role="alert" className="text-sm text-destructive">{problem}</p> : null}
        </div>

        <footer className="flex shrink-0 items-center justify-between gap-3 border-t border-border bg-card px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-4 max-md:sticky max-md:bottom-0 md:col-start-2 md:row-start-3 md:px-8 md:pb-6">
          <Button variant="outline" className="h-12 rounded-[14px] px-5 text-[15px] font-semibold" disabled={saving} onClick={resetLayout} title="Restore the original order and names. Deleted columns stay deleted.">Reset</Button>
          <div className="flex items-center gap-3 max-sm:flex-1 max-sm:[&>button:last-child]:flex-1">
            <Button variant="outline" className="h-12 rounded-[14px] px-5 text-[15px] font-semibold" disabled={saving} onClick={onClose}>Cancel</Button>
            <Button className={cn(ERP_FOREST_ACTION_BTN, "h-12 rounded-[14px] px-5 text-[15px] font-semibold")} disabled={saving || !dirty || Boolean(problem)} onClick={() => void save()}>{saving ? "Saving…" : "Save columns"}</Button>
          </div>
        </footer>
      </div>
    </DialogContent>
  </Dialog>;
}
