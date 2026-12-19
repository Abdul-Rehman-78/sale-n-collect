"use client";

import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { applyParentGroups, previewParentGroups } from "@/actions/collection-parents";
import { ChevronDown, Sparkles } from "lucide-react";
import { EmailStatusBadge } from "@/components/email-center/ui/email-status-badge";
import { PartyAvatar } from "@/components/collections/party-avatar";
import { CollectionsBone } from "@/components/collections/collections-route-skeleton";
import { ErpFormDialog, ERP_FORM_FOCUS_RING } from "@/components/ui/erp-form-dialog";
import {
  ErpAsideBubble,
  ErpAsideChip,
  ErpAsideFooter,
  ErpAsideIdentity,
  ErpAsideProgress,
  ErpAsideRow,
  ErpAsideStat,
  ErpAsideStatus,
} from "@/components/ui/erp-dialog-aside";
import { cn } from "@/lib/utils";
import type { ParentGroupSuggestion } from "@/lib/collections/parent-grouping";

export function ParentGroupReview({
  receivableIds,
  onClose,
  onApplied,
}: {
  receivableIds?: string[];
  onClose: () => void;
  onApplied: () => void;
}) {
  const [suggestions, setSuggestions] = useState<ParentGroupSuggestion[] | null>(null);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let cancelled = false;
    void previewParentGroups(receivableIds)
      .then((loaded) => {
        if (cancelled) return;
        setSuggestions(loaded);
        setChecked(new Set(loaded.flatMap((group) => group.members.filter((member) => member.checked).map((member) => member.id))));
      })
      .catch(() => {
        if (!cancelled) setError("Parent groups could not be suggested.");
      });
    return () => {
      cancelled = true;
    };
  }, [receivableIds]);

  function toggle(id: string) {
    setChecked((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function apply() {
    if (!suggestions || pending) return;
    const groups = suggestions
      .map((group) => ({
        parentId: group.parentId,
        name: group.name,
        entityType: group.entityType,
        receivableIds: group.members.filter((member) => checked.has(member.id)).map((member) => member.id),
      }))
      .filter((group) => group.receivableIds.length > 0);
    if (!groups.length) {
      onClose();
      return;
    }
    startTransition(async () => {
      const result = await applyParentGroups(groups);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success(result.created
        ? `Created ${result.created} group${result.created === 1 ? "" : "s"} and linked ${result.linked} receivable${result.linked === 1 ? "" : "s"}.`
        : `Linked ${result.linked} receivable${result.linked === 1 ? "" : "s"}.`);
      onApplied();
    });
  }

  const selectedCount = checked.size;

  function toggleGroup(group: ParentGroupSuggestion) {
    setChecked((current) => {
      const next = new Set(current);
      const all = group.members.every((member) => next.has(member.id));
      for (const member of group.members) {
        if (all) next.delete(member.id);
        else next.add(member.id);
      }
      return next;
    });
  }

  function toggleOpen(key: string) {
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function setAll(on: boolean) {
    setChecked(on ? new Set(suggestions?.flatMap((group) => group.members.map((member) => member.id)) ?? []) : new Set());
  }

  const totalMembers = suggestions?.reduce((sum, group) => sum + group.members.length, 0) ?? 0;
  const pct = totalMembers ? (selectedCount / totalMembers) * 100 : 0;
  const groupCount = suggestions?.length ?? 0;

  const aside = (
    <>
      <ErpAsideIdentity
        name={suggestions ? `${groupCount} suggested ${groupCount === 1 ? "group" : "groups"}` : "Suggested groups"}
        sub={suggestions ? `${totalMembers} receivable${totalMembers === 1 ? "" : "s"}` : "Looking…"}
        avatar={<ErpAsideBubble><Sparkles className="size-5" aria-hidden /></ErpAsideBubble>}
      />
      <ErpAsideStat label="Selected" value={`${selectedCount} of ${totalMembers}`} />
      {suggestions?.length ? (
        <div className="flex flex-wrap gap-2">
          <ErpAsideChip active={totalMembers > 0 && selectedCount === totalMembers} onClick={() => setAll(true)}>Select all</ErpAsideChip>
          <ErpAsideChip active={selectedCount === 0} onClick={() => setAll(false)}>Clear</ErpAsideChip>
        </div>
      ) : null}
      <ErpAsideFooter>
        <ErpAsideProgress value={pct} label="Share of receivables selected" />
        <ErpAsideStatus tone={selectedCount ? "ok" : "idle"}>
          High-confidence matches start selected. Receivables that already have a parent are left alone.
        </ErpAsideStatus>
        <div className="border-t border-white/20 pt-3">
          <ErpAsideRow label="To link" value={`${selectedCount} receivable${selectedCount === 1 ? "" : "s"}`} />
        </div>
      </ErpAsideFooter>
    </>
  );

  return (
    <ErpFormDialog
      open
      onOpenChange={(open) => { if (!open) onClose(); }}
      title="Review suggested groups"
      aside={aside}
      size="lg"
      tall
      fillBody
      busy={pending}
      submitLabel={`Apply ${selectedCount} selected`}
      busyLabel="Saving…"
      submitDisabled={!suggestions?.length || selectedCount === 0}
      onSubmit={apply}
    >
      <div className="scrollbar-hide min-h-0 flex-1 space-y-3 md:overflow-y-auto">
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        {!suggestions && !error ? (
          <div role="status" aria-label="Looking for groups" className="space-y-3">
            {[0, 1, 2].map((index) => (
              <div key={index} className="flex items-center gap-3 rounded-[18px] border border-border px-4 py-3.5">
                <CollectionsBone className="size-5 rounded-md" />
                <CollectionsBone className="size-10 shrink-0 rounded-full" />
                <div className="flex-1 space-y-2"><CollectionsBone className="h-3 w-2/5" /><CollectionsBone className="h-2.5 w-1/4" /></div>
              </div>
            ))}
          </div>
        ) : null}
        {suggestions && !suggestions.length ? <p className="py-10 text-center text-sm text-muted-foreground">No unlinked receivables can be grouped. They stay on their own numbers.</p> : null}
        {suggestions?.map((group, index) => {
          const picked = group.members.filter((member) => checked.has(member.id)).length;
          const allPicked = picked === group.members.length;
          const open = index === 0 ? !collapsed.has(group.key) : collapsed.has(group.key);
          return (
            <section key={group.key} className="overflow-hidden rounded-[18px] border border-border">
              <div className={cn("flex items-center gap-3 px-3.5 py-3", open && "border-b border-border bg-[var(--color-field)]")}>
                <input
                  type="checkbox"
                  className="size-5 shrink-0 accent-[var(--color-forest)]"
                  checked={allPicked}
                  ref={(node) => { if (node) node.indeterminate = picked > 0 && !allPicked; }}
                  onChange={() => toggleGroup(group)}
                  aria-label={`Select all receivables in ${group.name}`}
                />
                <button type="button" aria-expanded={open} onClick={() => toggleOpen(group.key)} className={cn("flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-lg text-left", ERP_FORM_FOCUS_RING)}>
                  <PartyAvatar name={group.name} phone={group.members[0]?.contactPhone} className="size-10" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold">{group.mode === "existing" ? `Add to ${group.name}` : group.name}</span>
                    <span className="block text-[12.5px] text-muted-foreground">{group.mode === "existing" ? "Existing group" : "New group"} · {group.entityType === "family" ? "Family" : "Company"}</span>
                  </span>
                  <EmailStatusBadge tone={picked ? "ready" : "neutral"} label={`${picked} of ${group.members.length}`} className={cn("tabular-nums", picked && "bg-[var(--color-lime)] text-[var(--color-ink-solid)]")} />
                  <ChevronDown className={cn("size-5 shrink-0 text-muted-foreground transition-transform duration-200", open && "rotate-180")} aria-hidden />
                </button>
              </div>
              {open ? (
                <ul className="space-y-0.5 p-2">
                  {group.members.map((member) => {
                    const on = checked.has(member.id);
                    return (
                      <li key={member.id}>
                        <label className={cn("flex min-h-14 cursor-pointer items-center gap-3 rounded-[14px] px-2.5 py-1.5 transition-colors", on ? "bg-[color-mix(in_oklab,var(--color-forest)_9%,var(--card))]" : "hover:bg-[var(--color-field)]")}>
                          <input type="checkbox" className="size-5 shrink-0 accent-[var(--color-forest)]" checked={on} onChange={() => toggle(member.id)} aria-label={member.partyName} />
                          <PartyAvatar name={member.partyName} phone={member.contactPhone} className="size-9" />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[14.5px] font-semibold">{member.partyName}</span>
                            <span className="block text-[12.5px] tabular-nums text-muted-foreground">{member.referenceNo}</span>
                          </span>
                          <EmailStatusBadge tone={member.checked ? "ready" : "neutral"} label={member.checked ? "High" : "Low"} className={cn("w-16", member.checked && "bg-[var(--color-lime)] text-[var(--color-ink-solid)]")} />
                        </label>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </section>
          );
        })}
      </div>
    </ErpFormDialog>
  );
}
