"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { commitCollectionsImport } from "@/actions/collections-import";
import { ParentGroupReview } from "@/components/collections/parent-group-review";
import { useLoadingRouter } from "@/components/loading/loading-provider";
import type { CollectionsImportFieldKey } from "@/lib/collections/csv";

const READY_AFTER = 50;
const BACKGROUND_CHUNK = 200;

export type CollectionsImportRelease = {
  ok: boolean;
  message: string;
  created: number;
  skippedDuplicates: number;
  errors: { rowNumber: number; errors: string[] }[];
  /** True when every row was saved before this call returned. */
  finished: boolean;
};

type ImportJob = {
  total: number;
  done: number;
  saved: number;
  error: string | null;
};

type StartInput = {
  fileName: string;
  rows: Partial<Record<CollectionsImportFieldKey, string>>[];
  suggestGroups?: boolean;
};

type CollectionsImportContextValue = {
  job: ImportJob | null;
  dismiss: () => void;
  start: (input: StartInput) => Promise<CollectionsImportRelease>;
  queueGroupReview: (receivableIds: string[]) => void;
};

const CollectionsImportContext = createContext<CollectionsImportContextValue | null>(null);

export function useCollectionsImport() {
  return useContext(CollectionsImportContext);
}

export function CollectionsImportProvider({ children }: { children: ReactNode }) {
  const router = useLoadingRouter();
  const pathname = usePathname();
  const pathnameRef = useRef(pathname);
  const [job, setJob] = useState<ImportJob | null>(null);
  const [reviewIds, setReviewIds] = useState<string[] | null>(null);
  const running = useRef(false);
  const suggestGroups = useRef(false);
  const createdIds = useRef<string[]>([]);
  const mounted = useRef(true);

  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  function publish(next: ImportJob | null) {
    if (mounted.current) setJob(next);
  }

  async function start(input: StartInput): Promise<CollectionsImportRelease> {
    if (running.current) {
      return {
        ok: false,
        message: "An import is already running.",
        created: 0,
        skippedDuplicates: 0,
        errors: [],
        finished: false,
      };
    }
    running.current = true;
    suggestGroups.current = Boolean(input.suggestGroups);
    createdIds.current = [];
    const rows = input.rows;
    let offset = 0;
    let created = 0;
    let skippedDuplicates = 0;
    const errors: CollectionsImportRelease["errors"] = [];
    let batchId: string | undefined;
    let resumeSeq: number | undefined;

    const take = async (size: number, finalize: boolean) => {
      const slice = rows.slice(offset, offset + size);
      const result = await commitCollectionsImport({
        fileName: input.fileName || "import.csv",
        rows: slice,
        duplicateHandling: "skip",
        source: "csv",
        batchId,
        totalRows: rows.length,
        firstRowNumber: offset + 2,
        finalize,
        resumeSeq,
      });
      if (!result.batchId) {
        throw new Error(result.message);
      }
      batchId = result.batchId;
      resumeSeq = result.nextSeq;
      created += result.created;
      createdIds.current.push(...(result.createdIds ?? []));
      skippedDuplicates += result.skippedDuplicates;
      errors.push(...result.errors);
      offset += slice.length;
      return result;
    };

    try {
      const firstSize = Math.min(READY_AFTER, rows.length);
      await take(firstSize, offset + firstSize >= rows.length);
      const finished = offset >= rows.length;
      if (!finished) {
        publish({ total: rows.length, done: offset, saved: created, error: null });
        const savedSoFar = created;
        const skippedSoFar = skippedDuplicates;
        const errorsSoFar = [...errors];
        void continueImport();
        return {
          ok: savedSoFar > 0 || errorsSoFar.length > 0 || skippedSoFar > 0,
          message: `${savedSoFar} receivable(s) are ready to use. The rest are still importing.`,
          created: savedSoFar,
          skippedDuplicates: skippedSoFar,
          errors: errorsSoFar,
          finished: false,
        };
      }
      running.current = false;
      refreshOpenCollectionsList(pathnameRef.current, () => router.refresh({ feedback: "silent" }));
      openGroupReview();
      return {
        ok: created > 0 || errors.length > 0 || skippedDuplicates > 0,
        message: summary(created, skippedDuplicates, errors.length),
        created,
        skippedDuplicates,
        errors,
        finished: true,
      };
    } catch (error) {
      running.current = false;
      const message = error instanceof Error ? error.message : "Import failed.";
      if (created > 0) {
        publish({ total: rows.length, done: offset, saved: created, error: message });
        openGroupReview();
      }
      return {
        ok: false,
        message: created > 0 ? `${message} ${created} record(s) were saved before this stopped.` : message,
        created,
        skippedDuplicates,
        errors,
        finished: offset >= rows.length,
      };
    }

    async function continueImport() {
      try {
        while (offset < rows.length) {
          const size = Math.min(BACKGROUND_CHUNK, rows.length - offset);
          await take(size, offset + size >= rows.length);
          publish({ total: rows.length, done: offset, saved: created, error: null });
          refreshOpenCollectionsList(pathnameRef.current, () => router.refresh({ feedback: "silent" }));
        }
        publish(null);
        openGroupReview();
      } catch (error) {
        const message = error instanceof Error ? error.message : "Import failed.";
        openGroupReview();
        publish({
          total: rows.length,
          done: offset,
          saved: created,
          error: created > 0 ? `${message} ${created} record(s) were saved.` : message,
        });
      } finally {
        running.current = false;
      }
    }

    function openGroupReview() {
      if (!suggestGroups.current || !createdIds.current.length || !mounted.current) return;
      setReviewIds([...createdIds.current]);
    }
  }

  return (
    <CollectionsImportContext.Provider value={{ job, dismiss: () => setJob(null), start, queueGroupReview: (ids) => { if (ids.length) setReviewIds(ids); } }}>
      {children}
      {reviewIds ? (
        <ParentGroupReview
          receivableIds={reviewIds}
          onClose={() => setReviewIds(null)}
          onApplied={() => {
            setReviewIds(null);
            router.refresh({ feedback: "silent" });
          }}
        />
      ) : null}
    </CollectionsImportContext.Provider>
  );
}

function refreshOpenCollectionsList(pathname: string | null, refresh: () => void) {
  if (
    pathname?.startsWith("/collections/receivables") ||
    pathname?.startsWith("/collections/board")
  ) {
    refresh();
  }
}

function summary(created: number, skipped: number, rejected: number) {
  const duplicates = skipped ? `, ${skipped} duplicate(s) skipped` : "";
  const rejectedText = rejected ? `, ${rejected} row(s) rejected` : "";
  return `${created} receivable(s) created${duplicates}${rejectedText}.`;
}

export function CollectionsImportPopup({ offsetBottom = false }: { offsetBottom?: boolean }) {
  const context = useCollectionsImport();
  const job = context?.job;
  if (!job || job.done >= job.total) return null;
  const left = Math.max(job.total - job.done, 0);
  const ratio = job.total > 0 ? Math.min(100, Math.round((job.done / job.total) * 100)) : 0;
  return (
    <aside
      className="fixed z-50 w-[min(280px,calc(100vw-2rem))] rounded-[24px] border border-[var(--color-border-subtle)] bg-card p-4 text-start shadow-[0_8px_30px_rgb(19_19_19/8%)]"
      dir="ltr"
      lang="en"
      style={{
        right: 24,
        bottom: offsetBottom
          ? "calc(136px + env(safe-area-inset-bottom, 0px))"
          : "calc(80px + env(safe-area-inset-bottom, 0px))",
      }}
      role="status"
      aria-live="polite"
    >
      <p className="text-sm font-semibold text-[var(--color-ink)]">
        {job.error ? "Import stopped" : "Importing records"}
      </p>
      {job.error ? (
        <>
          <p className="mt-1 text-sm text-destructive">{job.error}</p>
          <button
            type="button"
            className="mt-3 h-11 rounded-xl px-3 text-sm font-medium text-[var(--color-ink)]"
            onClick={() => context?.dismiss()}
          >
            Close
          </button>
        </>
      ) : (
        <>
          <p className="mt-1 text-sm text-muted-foreground">{left} left</p>
          <p className="text-xs text-muted-foreground">{job.saved} ready to use</p>
          <div
            className="mt-3 h-1 overflow-hidden rounded-full bg-foreground/10"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={job.total}
            aria-valuenow={job.done}
            aria-valuetext={`${left} left`}
          >
            <div className="h-full rounded-full bg-[var(--color-forest)]" style={{ width: `${ratio}%` }} />
          </div>
        </>
      )}
    </aside>
  );
}
