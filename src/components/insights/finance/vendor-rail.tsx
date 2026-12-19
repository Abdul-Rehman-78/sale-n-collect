"use client";

import { useMemo, useRef, useState } from "react";
import { Building2, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import type { VendorRailItem } from "@/lib/insights/finance/types";
import { cn } from "@/lib/utils";

type Props = {
  vendors: VendorRailItem[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  searchRef?: React.RefObject<HTMLInputElement | null>;
};

export function VendorRail({ vendors, selectedId, onSelect, searchRef }: Props) {
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<"spend" | "name">("spend");
  const listRef = useRef<HTMLUListElement>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    let rows = vendors;
    if (q) rows = rows.filter((v) => v.name.toLowerCase().includes(q));
    rows = [...rows].sort((a, b) =>
      sort === "name" ? a.name.localeCompare(b.name) : b.ytdSpend - a.ytdSpend
    );
    return rows;
  }, [vendors, search, sort]);

  return (
    <aside className="vendor-rail vendor-rail--desktop" aria-label="Vendors">
      <div className="mb-3 space-y-2">
        <button
          type="button"
          className="vendor-item w-full text-left"
          aria-selected={!selectedId}
          onClick={() => onSelect(null)}
        >
          <span className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <Building2 className="size-4" aria-hidden />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium">All vendors</span>
            <span className="text-xs text-muted-foreground">Company view</span>
          </span>
        </button>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            ref={searchRef}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search vendors"
            className="pl-9"
            aria-label="Search vendors"
          />
        </div>
        <div className="flex flex-wrap gap-1">
          <button
            type="button"
            className={cn("fin-badge fin-badge--info", sort === "spend" && "ring-1 ring-[var(--color-violet-deep)]")}
            onClick={() => setSort("spend")}
          >
            By spend
          </button>
          <button
            type="button"
            className={cn("fin-badge fin-badge--mute bg-muted text-muted-foreground", sort === "name" && "ring-1")}
            onClick={() => setSort("name")}
          >
            A–Z
          </button>
        </div>
      </div>
      <ul ref={listRef} className="space-y-0.5" role="listbox" aria-label="Vendor list">
        {filtered.map((v) => (
          <li key={v.id} role="option" aria-selected={selectedId === v.id}>
            <button
              type="button"
              className="vendor-item w-full text-left"
              aria-selected={selectedId === v.id}
              onClick={() => onSelect(v.id)}
            >
              <span className="flex size-10 items-center justify-center rounded-full bg-[var(--color-violet-soft)] text-xs font-semibold text-[var(--color-ink)]">
                {v.name.slice(0, 2).toUpperCase()}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm">{v.name}</span>
                <span className="text-xs fin-num text-muted-foreground">{v.ytdSpendLabel}</span>
              </span>
              <span className="text-right text-xs">
                {v.overdueAmount > 0 ? (
                  <span className="fin-badge fin-badge--bad">{v.overdueLabel}</span>
                ) : v.openPoCount > 0 ? (
                  <span className="fin-badge fin-badge--info">{v.openPoCount} PO</span>
                ) : null}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </aside>
  );
}
