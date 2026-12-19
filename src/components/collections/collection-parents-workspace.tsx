"use client";

import { Kpi } from "@/components/ui/kpi";
import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronDown, Plus, Search, Trash2, X } from "lucide-react";
import { EmailStatusBadge } from "@/components/email-center/ui/email-status-badge";
import { AppHeaderSlot } from "@/components/app-header-slot";
import { PartyAvatar } from "@/components/collections/party-avatar";
import { ParentGroupReview } from "@/components/collections/parent-group-review";
import {
  deleteCollectionParent,
  listParentLinkCandidates,
  saveCollectionParent,
  setCollectionParentMembers,
  type CollectionParentMemberRow,
} from "@/actions/collection-parents";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { GeminiMark } from "@/components/ui/gemini-mark";
import { Input } from "@/components/ui/input";
import { CollectionsBone } from "@/components/collections/collections-route-skeleton";
import {
  ERP_FORM_CHOICE_OFF,
  ERP_FORM_CHOICE_ON,
  ERP_FORM_FIELD,
  ERP_FORM_FOCUS_RING,
  ERP_FORM_PILL,
  ErpFormDialog,
} from "@/components/ui/erp-form-dialog";
import {
  ERP_ASIDE_FIELD,
  ERP_ASIDE_LABEL,
  ErpAsideIdentity,
  ErpAsideSegments,
  ErpAsideSwitch,
  ErpAvatarStack,
} from "@/components/ui/erp-dialog-aside";
import {
  COLLECTION_PARENT_TYPE_LABEL,
  COLLECTION_PARENT_TYPES,
  type CollectionParentType,
} from "@/lib/collections/parent-routing";
import { formatDisplayPhone, formatPhoneInputAsYouType } from "@/lib/phone";
import { cn } from "@/lib/utils";
import type { CollectionParent } from "@/types/database";

const AUTO_GROUP_BTN =
  "gap-2 border-[#E1E1F0] bg-card bg-[radial-gradient(90%_70%_at_0%_0%,rgba(80,125,245,0.14),transparent_60%),radial-gradient(70%_60%_at_100%_0%,rgba(235,110,140,0.10),transparent_60%)] shadow-xs hover:border-[#CFD2EC] hover:bg-card dark:border-border/80 dark:bg-[radial-gradient(90%_70%_at_0%_0%,rgba(80,125,245,0.18),transparent_60%),radial-gradient(70%_60%_at_100%_0%,rgba(235,110,140,0.12),transparent_60%)] dark:hover:bg-card";

/** Solid ink black (lime in dark mode), matching the Pending Cash "Add receivable" button. */
const NEW_PARENT_BLACK_BTN =
  "border-transparent bg-[var(--color-ink-solid)] text-white shadow-none transition-[transform,background-color,color] duration-150 hover:bg-[color-mix(in_oklab,var(--color-ink-solid)_85%,white)] active:scale-[0.96] dark:bg-[var(--color-lime)] dark:text-[var(--color-on-forest)] dark:hover:bg-[var(--color-lime-strong)]";

type Draft = {
  id?: string;
  name: string;
  entityType: CollectionParentType;
  whatsappPhone: string;
  centralizedDelivery: boolean;
};

type Filter = "all" | "central" | "needs";

const emptyDraft = (): Draft => ({
  name: "",
  entityType: "company",
  whatsappPhone: "",
  centralizedDelivery: false,
});

function memberCountLabel(count: number) {
  return count === 1 ? "1 member" : `${count} members`;
}

/** Landing-page footer WhatsApp mark: outlined bubble with a solid handset. */
function WhatsAppMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={className}>
      <path fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38A9.82 9.82 0 0 0 12.04 21.83c5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0 0 12.04 2Z" />
      <path fill="currentColor" d="M8.53 7.33c-.16 0-.43.06-.66.31-.22.25-.87.86-.87 2.07s.89 2.39 1 2.56c.14.17 1.76 2.67 4.25 3.73.59.27 1.05.42 1.41.53.59.19 1.13.16 1.56.1.48-.07 1.46-.6 1.67-1.18.21-.58.21-1.07.15-1.18-.06-.1-.22-.16-.47-.27-.25-.14-1.47-.74-1.69-.82-.23-.08-.37-.12-.56.12-.16.25-.64.81-.78.97-.15.17-.29.19-.53.07-.26-.13-1.06-.39-2-.99-.74-.66-1.23-1.47-1.38-1.72-.12-.24-.01-.39.11-.5.11-.11.27-.29.37-.44.1-.14.14-.27.22-.43.08-.17.04-.31-.02-.43-.06-.11-.56-1.35-.77-1.84-.2-.48-.4-.42-.56-.43-.14 0-.3-.01-.47-.01Z" />
    </svg>
  );
}

function StatusTag({ row }: { row: CollectionParent }) {
  if (row.centralizedDelivery) return <EmailStatusBadge tone="ready" label="Centralized" className="bg-[var(--color-lime)] text-[var(--color-ink-solid)]" />;
  return <EmailStatusBadge tone="neutral" label={row.whatsappPhone ? "Number set" : "No number"} />;
}

function Switch({ checked, disabled, label, onChange }: { checked: boolean; disabled?: boolean; label: string; onChange: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      className={cn(
        "flex h-[30px] w-[52px] shrink-0 items-center rounded-full p-[3px] transition-colors disabled:cursor-not-allowed disabled:opacity-60",
        checked ? "justify-end bg-[var(--color-forest)]" : "justify-start bg-[#bdbaaf] dark:bg-[#525252]",
      )}
    >
      <span className="block size-6 rounded-full bg-white" />
    </button>
  );
}

function MemberChip({ member, onRemove, busy }: { member: CollectionParentMemberRow; onRemove?: () => void; busy: boolean }) {
  return (
    <div className="flex min-h-11 items-center gap-3 rounded-2xl border border-[var(--color-border-subtle)] px-3 py-2">
      <PartyAvatar name={member.partyName} phone={member.contactPhone} className="size-9" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{member.partyName}</p>
        <p className="truncate text-xs tabular-nums text-muted-foreground">
          {member.referenceNo}
          {member.contactPhone ? ` · ${formatDisplayPhone(member.contactPhone)}` : ""}
        </p>
      </div>
      {onRemove ? (
        <Button variant="ghost" className="min-h-10 rounded-full bg-[var(--color-field)] px-3 text-xs" disabled={busy} onClick={onRemove}>
          Remove
        </Button>
      ) : null}
    </div>
  );
}

function DetailPane({
  row,
  members,
  canManage,
  busy,
  onEdit,
  onDelete,
  onToggleCentral,
  onRemoveMember,
  onAddMember,
  onAddNumber,
}: {
  row: CollectionParent;
  members: CollectionParentMemberRow[];
  canManage: boolean;
  busy: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onToggleCentral: () => void;
  onRemoveMember: (member: CollectionParentMemberRow) => void;
  onAddMember: () => void;
  onAddNumber: () => void;
}) {
  const hasNumber = Boolean(row.whatsappPhone);
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3 md:gap-4">
        <PartyAvatar name={row.name} phone={row.whatsappPhone} className="size-12 md:size-14" />
        <div className="min-w-0 flex-1 basis-48">
          <h2 className="truncate text-lg font-bold tracking-tight md:text-[1.375rem]">{row.name}</h2>
          <p className="text-sm text-muted-foreground">
            {COLLECTION_PARENT_TYPE_LABEL[row.entityType] ?? row.entityType} · {memberCountLabel(members.length)}
          </p>
        </div>
        {canManage ? (
          <div className="flex gap-2">
            <Button variant="outline" className="min-h-11 rounded-full px-5" onClick={onEdit}>Edit</Button>
            <Button variant="outline" className="min-h-11 min-w-11 rounded-full px-0 text-destructive" onClick={onDelete} aria-label={`Delete ${row.name}`}>
              <Trash2 className="size-4" />
            </Button>
          </div>
        ) : null}
      </div>

      <section className="space-y-4 rounded-[20px] bg-[var(--color-field)] p-4 md:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-xs font-bold uppercase tracking-[0.06em] text-muted-foreground">Delivery route</h3>
          <div className="flex items-center gap-2.5">
            <span className="text-sm font-semibold">Centralized delivery</span>
            <Switch
              checked={row.centralizedDelivery}
              disabled={!canManage || busy || (!hasNumber && !row.centralizedDelivery)}
              label={`Centralized delivery for ${row.name}`}
              onChange={onToggleCentral}
            />
          </div>
        </div>

        {hasNumber ? (
          <>
            <div className="flex flex-col gap-3 md:flex-row md:items-stretch md:gap-0">
              <div className="flex min-w-48 flex-col gap-1 self-start rounded-[20px] bg-[var(--color-forest)] px-5 py-4 text-white md:self-center">
                <span className="flex items-center gap-2 text-xs font-semibold text-white/75">
                  <WhatsAppMark className="size-5 text-white" />
                  Official WhatsApp
                </span>
                <span className="text-xl font-bold tabular-nums tracking-wide md:text-[1.375rem]">{formatDisplayPhone(row.whatsappPhone)}</span>
              </div>
              {members.length ? (
                <>
                  <div className="hidden w-7 shrink-0 self-center border-t-2 border-[var(--color-forest)]/40 md:block" aria-hidden />
                  {members.length > 1 ? (
                    <div
                      className="my-8 hidden w-5 shrink-0 rounded-r-2xl border-2 border-l-0 border-[var(--color-forest)]/40 md:block"
                      aria-hidden
                    />
                  ) : null}
                  <ul className="min-w-0 flex-1 space-y-2.5">
                    {members.map((member) => (
                      <li key={member.id} className="flex h-16 items-center gap-3 rounded-2xl bg-card px-4">
                        <PartyAvatar name={member.partyName} phone={member.contactPhone} className="size-9" />
                        <span className="min-w-0 flex-1 truncate text-sm font-semibold">{member.partyName}</span>
                        <EmailStatusBadge tone="ready" label="Own invoice" className="hidden sm:inline-flex bg-[var(--color-lime)] text-[var(--color-ink-solid)]" />
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}
            </div>
            <p className="text-sm leading-relaxed text-muted-foreground">
              {row.centralizedDelivery
                ? "All invoices arrive in one chat from this number. Each member is still billed on their own invoice."
                : "Centralized delivery is off. Invoices go to each member’s own WhatsApp number."}
            </p>
          </>
        ) : (
          <div className="flex flex-wrap items-center gap-4 rounded-[18px] border-[1.5px] border-dashed border-[var(--color-border-subtle)] bg-card p-5">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-[var(--color-violet-soft)] text-[#1b1b1a]">
              <WhatsAppMark className="size-5" />
            </span>
            <div className="min-w-48 flex-1">
              <p className="font-semibold">No official number yet</p>
              <p className="text-sm text-muted-foreground">
                Add one so invoices for {members.length === 1 ? "this member" : `all ${members.length} members`} go to the same chat.
              </p>
            </div>
            {canManage ? <Button className="min-h-11 rounded-full px-5" onClick={onAddNumber}>Add number</Button> : null}
          </div>
        )}
      </section>

      <section>
        <h3 className="mb-2.5 text-xs font-bold uppercase tracking-[0.06em] text-muted-foreground">Members</h3>
        <div className="space-y-2">
          {members.length ? (
            members.map((member) => (
              <MemberChip key={member.id} member={member} busy={busy} onRemove={canManage ? () => onRemoveMember(member) : undefined} />
            ))
          ) : (
            <p className="rounded-2xl border border-[var(--color-border-subtle)] px-4 py-3 text-sm text-muted-foreground">No members linked.</p>
          )}
          {canManage ? (
            <button
              type="button"
              onClick={onAddMember}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border-[1.5px] border-dashed border-[var(--color-border-subtle)] text-sm font-semibold transition-colors hover:bg-[var(--color-field)]"
            >
              <Plus className="size-4" />
              Add member
            </button>
          ) : null}
        </div>
      </section>
    </div>
  );
}

export function CollectionParentsWorkspace({
  initialRows,
  initialMembers,
  canManage,
}: {
  initialRows: CollectionParent[];
  initialMembers: CollectionParentMemberRow[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [rows, setRows] = useState(initialRows);
  const [members, setMembers] = useState(initialMembers);
  const [selectedId, setSelectedId] = useState<string | null>(initialRows[0]?.id ?? null);
  const [mobileOpen, setMobileOpen] = useState(true);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [candidates, setCandidates] = useState<CollectionParentMemberRow[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [membersReady, setMembersReady] = useState(false);
  const [memberQuery, setMemberQuery] = useState("");
  const [memberTab, setMemberTab] = useState<"all" | "selected">("all");
  const [pending, startTransition] = useTransition();
  useEffect(() => setRows(initialRows), [initialRows]);
  useEffect(() => setMembers(initialMembers), [initialMembers]);

  useEffect(() => {
    if (!rows.length) {
      setSelectedId(null);
      return;
    }
    if (!selectedId || !rows.some((row) => row.id === selectedId)) setSelectedId(rows[0].id);
  }, [rows, selectedId]);

  const membersByParent = useMemo(() => {
    const grouped = new Map<string, CollectionParentMemberRow[]>();
    for (const member of members) {
      if (!member.parentId) continue;
      const list = grouped.get(member.parentId) ?? [];
      list.push(member);
      grouped.set(member.parentId, list);
    }
    return grouped;
  }, [members]);

  const stats = useMemo(
    () => ({
      groups: rows.length,
      members: members.filter((member) => member.parentId).length,
      central: rows.filter((row) => row.centralizedDelivery).length,
      needsNumber: rows.filter((row) => !row.whatsappPhone).length,
    }),
    [rows, members],
  );

  const visibleRows = useMemo(() => {
    const text = query.trim().toLowerCase();
    return rows.filter((row) => {
      if (filter === "central" && !row.centralizedDelivery) return false;
      if (filter === "needs" && row.whatsappPhone) return false;
      if (!text) return true;
      return row.name.toLowerCase().includes(text) || row.whatsappPhone.includes(text.replace(/\s+/g, ""));
    });
  }, [rows, filter, query]);

  const shownCandidates = useMemo(() => {
    const text = memberQuery.trim().toLowerCase();
    const picked = new Set(selectedIds);
    return candidates
      .filter((row) => (memberTab === "selected" ? picked.has(row.id) : true))
      .filter((row) => !text || row.partyName.toLowerCase().includes(text) || row.referenceNo.toLowerCase().includes(text));
  }, [candidates, memberQuery, memberTab, selectedIds]);

  const selectedRow = rows.find((row) => row.id === selectedId) ?? null;

  function selectRow(id: string) {
    if (id === selectedId) {
      setMobileOpen((open) => !open);
      return;
    }
    setSelectedId(id);
    setMobileOpen(true);
  }

  function draftFromRow(row: CollectionParent): Draft {
    return {
      id: row.id,
      name: row.name,
      entityType: row.entityType,
      whatsappPhone: row.whatsappPhone ? formatDisplayPhone(row.whatsappPhone) : "",
      centralizedDelivery: row.centralizedDelivery,
    };
  }

  function openEdit(row?: CollectionParent) {
    setMemberQuery("");
    setMemberTab("all");
    setCandidates([]);
    setSelectedIds([]);
    setMembersReady(false);
    setDraft(row ? draftFromRow(row) : emptyDraft());
  }

  useEffect(() => {
    if (!draft) return;
    const parentId = draft.id;
    let cancelled = false;
    void listParentLinkCandidates()
      .then((loaded) => {
        if (cancelled) return;
        setCandidates(loaded);
        setSelectedIds(parentId ? loaded.filter((row) => row.parentId === parentId).map((row) => row.id) : []);
        setMembersReady(true);
      })
      .catch(() => {
        if (!cancelled) toast.error("Members could not be loaded.");
      });
    return () => {
      cancelled = true;
    };
    // Reload candidates only when a dialog opens or switches group.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft?.id, Boolean(draft)]);

  function toggleMember(id: string) {
    setSelectedIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  }

  function save() {
    if (!draft || pending || !membersReady) return;
    startTransition(async () => {
      const result = await saveCollectionParent(draft);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      if (draft.id || selectedIds.length) {
        const linked = await setCollectionParentMembers(result.id, selectedIds);
        if (!linked.ok) {
          toast.error(linked.message);
          router.refresh();
          return;
        }
      }
      if (!draft.id) setSelectedId(result.id);
      setDraft(null);
      toast.success(draft.id ? "Parent group updated." : "Parent group created.");
      router.refresh();
    });
  }

  function remove() {
    if (!deleteId || pending) return;
    startTransition(async () => {
      const result = await deleteCollectionParent(deleteId);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      setDeleteId(null);
      toast.success("Parent group deleted.");
      router.refresh();
    });
  }

  function toggleCentral(row: CollectionParent) {
    if (pending) return;
    const next = !row.centralizedDelivery;
    startTransition(async () => {
      const result = await saveCollectionParent({ ...draftFromRow(row), centralizedDelivery: next });
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      setRows((current) => current.map((item) => item.id === row.id ? { ...item, centralizedDelivery: next } : item));
      toast.success(next ? "Centralized delivery on." : "Centralized delivery off.");
      router.refresh();
    });
  }

  function removeMember(row: CollectionParent, member: CollectionParentMemberRow) {
    if (pending) return;
    const keep = (membersByParent.get(row.id) ?? []).filter((item) => item.id !== member.id).map((item) => item.id);
    startTransition(async () => {
      const result = await setCollectionParentMembers(row.id, keep);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      setMembers((current) => current.map((item) => item.id === member.id ? { ...item, parentId: null, parentName: "" } : item));
      toast.success("Member removed.");
      router.refresh();
    });
  }

  const chips: { key: Filter; label: string }[] = [
    { key: "all", label: `All ${stats.groups}` },
    { key: "central", label: `Centralized ${stats.central}` },
    { key: "needs", label: `Needs number ${stats.needsNumber}` },
  ];

  function pane(row: CollectionParent) {
    return (
      <DetailPane
        row={row}
        members={membersByParent.get(row.id) ?? []}
        canManage={canManage}
        busy={pending}
        onEdit={() => openEdit(row)}
        onDelete={() => setDeleteId(row.id)}
        onToggleCentral={() => toggleCentral(row)}
        onRemoveMember={(member) => removeMember(row, member)}
        onAddMember={() => openEdit(row)}
        onAddNumber={() => openEdit(row)}
      />
    );
  }

  return (
    <div className="erp-english-only-pane erp-main-safe-bottom w-full space-y-6 pb-8 [zoom:0.9]" dir="ltr" lang="en">
      {canManage ? (
        <>
          <AppHeaderSlot>
            <div className="flex items-center gap-2">
              <Button variant="outline" className={cn(AUTO_GROUP_BTN, "h-10 min-h-10 gap-2 rounded-full px-4 text-[13px] text-foreground")} onClick={() => setReviewOpen(true)}>
                <GeminiMark className="size-4 shrink-0 scale-125" />
                Auto group
              </Button>
              <Button className={cn(NEW_PARENT_BLACK_BTN, "h-10 min-h-10 gap-2 rounded-full px-4 text-[13px]")} onClick={() => openEdit()}>
                New parent<Plus className="size-4" />
              </Button>
            </div>
          </AppHeaderSlot>
          <div className="flex gap-2 md:hidden">
            <Button variant="outline" className={cn(AUTO_GROUP_BTN, "min-h-12 rounded-full px-4 text-foreground")} onClick={() => setReviewOpen(true)} aria-label="Auto group">
              <GeminiMark className="size-4 shrink-0 scale-125" />
            </Button>
            <Button className={cn(NEW_PARENT_BLACK_BTN, "min-h-12 flex-1 rounded-full")} onClick={() => openEdit()}>
              New parent<Plus className="size-[18px]" />
            </Button>
          </div>
        </>
      ) : null}

      {reviewOpen ? (
        <ParentGroupReview
          onClose={() => setReviewOpen(false)}
          onApplied={() => {
            setReviewOpen(false);
            router.refresh();
          }}
        />
      ) : null}

      <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(14rem,1fr))]">
        <Kpi tone="hero" label="Parent groups" value={stats.groups.toLocaleString("en-PK")} caption="One WhatsApp number each" />
        <Kpi label="Members covered" value={stats.members.toLocaleString("en-PK")} caption="Each keeps a separate invoice" />
        <Kpi label="Centralized delivery" value={stats.central.toLocaleString("en-PK")} suffix={`of ${stats.groups}`} caption="Invoices sent to one chat" visual={{ kind: "progress", value: stats.groups ? stats.central / stats.groups : 0 }} />
        <Kpi tone="warn" litWhen={stats.needsNumber} label="Need a number" value={stats.needsNumber.toLocaleString("en-PK")} caption="Add one to centralize" />
      </div>

      {!rows.length ? (
        <div className="rounded-[var(--radius-card)] bg-card p-8 text-sm text-muted-foreground">No parent groups yet.</div>
      ) : (
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
          <aside className="w-full min-w-0 space-y-3.5 rounded-[var(--radius-card)] bg-card p-3.5 md:p-4 lg:w-[26rem] lg:shrink-0">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                aria-label="Search parent groups"
                placeholder="Search parent groups"
                className="h-11 min-h-11 rounded-full border-transparent bg-[var(--color-field)] pl-10"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              {query ? (
                <button type="button" aria-label="Clear search" className="absolute top-1/2 right-3 -translate-y-1/2 p-1 text-muted-foreground" onClick={() => setQuery("")}>
                  <X className="size-4" />
                </button>
              ) : null}
            </div>
            <div className="no-scrollbar -mx-0.5 flex gap-2 overflow-x-auto px-0.5">
              {chips.map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  aria-pressed={filter === chip.key}
                  onClick={() => setFilter(chip.key)}
                  className={cn(
                    "h-9 shrink-0 rounded-full px-3.5 text-xs font-semibold transition-colors",
                    filter === chip.key ? "bg-[var(--color-ink-solid)] text-white" : "bg-[var(--color-field)] text-foreground/80",
                  )}
                >
                  {chip.label}
                </button>
              ))}
            </div>
            <ul className="space-y-1.5">
              {visibleRows.map((row) => {
                const active = row.id === selectedId;
                const count = membersByParent.get(row.id)?.length ?? 0;
                return (
                  <li key={row.id}>
                    <button
                      type="button"
                      aria-pressed={active}
                      aria-expanded={active && mobileOpen}
                      onClick={() => selectRow(row.id)}
                      className={cn(
                        "flex min-h-16 w-full items-center gap-3 rounded-[18px] px-3.5 py-3 text-left transition-colors",
                        active ? "bg-[var(--color-violet-soft)] text-[#1b1b1a]" : "hover:bg-[var(--color-field)]",
                      )}
                    >
                      <PartyAvatar name={row.name} phone={row.whatsappPhone} className="size-10" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[0.9375rem] font-semibold">{row.name}</span>
                        <span className={cn("block text-xs", active ? "text-[#1b1b1a]/70" : "text-muted-foreground")}>{memberCountLabel(count)}</span>
                      </span>
                      <StatusTag row={row} />
                      <ChevronDown className={cn("size-4 shrink-0 transition-transform duration-200 lg:hidden", active && mobileOpen && "rotate-180")} aria-hidden />
                    </button>
                    {active && mobileOpen ? (
                      <div className="px-1 pt-4 pb-2 lg:hidden">{pane(row)}</div>
                    ) : null}
                  </li>
                );
              })}
              {!visibleRows.length ? <li className="px-2 py-6 text-center text-sm text-muted-foreground">No groups match.</li> : null}
            </ul>
          </aside>

          <section className="hidden min-w-0 flex-1 rounded-[var(--radius-card)] bg-card p-6 lg:block">
            {selectedRow ? pane(selectedRow) : null}
          </section>
        </div>
      )}

      {draft ? (
        <ErpFormDialog
          open
          onOpenChange={(open) => { if (!open) setDraft(null); }}
          title={draft.id ? "Edit parent group" : "New parent"}
          size="lg"
          tall
          fillBody
          busy={pending}
          submitDisabled={!membersReady}
          submitLabel={draft.id ? "Save changes" : "Create parent"}
          busyLabel="Saving…"
          onSubmit={save}
          aside={
            <>
              <ErpAsideIdentity
                name={draft.name || "New parent"}
                phone={draft.whatsappPhone}
                sub={`${COLLECTION_PARENT_TYPE_LABEL[draft.entityType]} · ${memberCountLabel(selectedIds.length)}`}
              />
              <div>
                <label htmlFor="parent-name" className={ERP_ASIDE_LABEL}>Parent name</label>
                <input
                  id="parent-name"
                  className={ERP_ASIDE_FIELD}
                  placeholder="Company, organization or family name"
                  autoComplete="off"
                  value={draft.name}
                  onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                />
              </div>
              <div>
                <span className={ERP_ASIDE_LABEL}>Type</span>
                <ErpAsideSegments
                  label="Parent type"
                  value={draft.entityType}
                  options={COLLECTION_PARENT_TYPES.map((value) => ({ value, label: COLLECTION_PARENT_TYPE_LABEL[value] }))}
                  onChange={(entityType) => setDraft({ ...draft, entityType })}
                />
              </div>
              <div>
                <label htmlFor="parent-whatsapp" className={ERP_ASIDE_LABEL}>Official WhatsApp number</label>
                <span className="flex h-12 items-center gap-2.5 rounded-[14px] border border-white/25 bg-white/10 px-3.5 focus-within:border-[var(--color-lime)] focus-within:bg-white/15 focus-within:ring-4 focus-within:ring-[color-mix(in_oklab,var(--color-lime)_28%,transparent)]">
                  <WhatsAppMark className="size-5 shrink-0 text-[var(--color-lime)]" />
                  <input
                    id="parent-whatsapp"
                    className="min-w-0 flex-1 bg-transparent text-[15px] font-medium tabular-nums text-white outline-none placeholder:text-white/50"
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="0300 1234567"
                    value={draft.whatsappPhone}
                    onChange={(event) => setDraft({ ...draft, whatsappPhone: formatPhoneInputAsYouType(event.target.value) })}
                  />
                </span>
              </div>
              <div className="rounded-2xl bg-white/10 p-4">
                <div className="flex items-center gap-3">
                  <p className="flex-1 text-[15px] font-semibold">Centralized delivery</p>
                  <ErpAsideSwitch
                    checked={draft.centralizedDelivery}
                    label="Centralized delivery"
                    onChange={() => setDraft({ ...draft, centralizedDelivery: !draft.centralizedDelivery })}
                  />
                </div>
                <p className="mt-2.5 text-[13px] leading-relaxed text-white/80">
                  {draft.centralizedDelivery
                    ? "Every member’s invoice goes to the number above, including Monthly Run now and automations."
                    : "Off. Each member’s invoice goes to their own WhatsApp number."}
                </p>
              </div>
            </>
          }
        >
          <div className="flex shrink-0 items-center gap-3">
            <p className="flex-1 text-[13px] font-semibold">Members</p>
            {selectedIds.length ? (
              <div className="flex items-center gap-2.5">
                <ErpAvatarStack people={candidates.filter((row) => selectedIds.includes(row.id)).map((row) => ({ name: row.partyName, phone: row.contactPhone }))} max={3} />
                <span className="text-sm font-semibold tabular-nums">{selectedIds.length} selected</span>
                <button type="button" className={cn("min-h-9 rounded-full bg-[var(--color-field)] px-3 text-[13px] font-semibold hover:bg-muted", ERP_FORM_FOCUS_RING)} onClick={() => setSelectedIds([])}>Clear</button>
              </div>
            ) : (
              <span className="text-sm text-muted-foreground">None selected</span>
            )}
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2.5">
            <div className="relative min-w-40 flex-1 basis-48">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                aria-label="Search receivables"
                className={cn(ERP_FORM_FIELD, "pl-10")}
                placeholder="Search name or RCV number"
                value={memberQuery}
                onChange={(event) => setMemberQuery(event.target.value)}
              />
            </div>
            <div role="group" aria-label="List filter" className="flex gap-2">
              {([["all", `All ${candidates.length}`], ["selected", `Selected ${selectedIds.length}`]] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={memberTab === key}
                  onClick={() => setMemberTab(key)}
                  className={cn(ERP_FORM_PILL, "tabular-nums", ERP_FORM_FOCUS_RING, memberTab === key ? cn("text-[var(--color-forest)] dark:text-foreground", ERP_FORM_CHOICE_ON) : ERP_FORM_CHOICE_OFF)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="scrollbar-hide -mx-2 min-h-0 flex-1 space-y-0.5 px-2 pb-2 max-md:max-h-[50dvh] max-md:overflow-y-auto md:overflow-y-auto">
            {!membersReady ? (
              <div role="status" aria-label="Loading members" className="space-y-1">
                {[0, 1, 2, 3].map((index) => (
                  <div key={index} className="flex items-center gap-3.5 px-3 py-2.5">
                    <CollectionsBone className="size-5 rounded-md" />
                    <CollectionsBone className="size-10 shrink-0 rounded-full" />
                    <div className="flex-1 space-y-2"><CollectionsBone className="h-3 w-2/5" /><CollectionsBone className="h-2.5 w-1/4" /></div>
                  </div>
                ))}
              </div>
            ) : null}
            {membersReady && !candidates.length ? <p className="py-10 text-center text-sm text-muted-foreground">No receivables yet.</p> : null}
            {membersReady && candidates.length > 0 && !shownCandidates.length ? <p className="py-10 text-center text-sm text-muted-foreground">Nothing matches.</p> : null}
            {membersReady ? shownCandidates.map((row) => {
              const elsewhere = row.parentId && row.parentId !== draft.id ? row.parentName : "";
              const on = selectedIds.includes(row.id);
              return (
                <label key={row.id} className={cn("flex min-h-16 cursor-pointer items-center gap-3.5 rounded-2xl px-3 py-2 transition-colors md:min-h-[3.75rem]", on ? "bg-[color-mix(in_oklab,var(--color-forest)_9%,var(--card))]" : "hover:bg-[var(--color-field)]")}>
                  <input type="checkbox" className="size-5 shrink-0 accent-[var(--color-forest)]" checked={on} onChange={() => toggleMember(row.id)} aria-label={row.partyName} />
                  <PartyAvatar name={row.partyName} phone={row.contactPhone} className="size-10" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14.5px] font-semibold">{row.partyName}</span>
                    <span className="block truncate text-[12.5px] tabular-nums text-muted-foreground">
                      {row.referenceNo}{row.contactPhone ? ` · ${formatDisplayPhone(row.contactPhone)}` : ""}
                    </span>
                  </span>
                  {elsewhere ? <EmailStatusBadge tone="warning" label={`In ${elsewhere}`} className="max-w-32 truncate" /> : null}
                </label>
              );
            }) : null}
          </div>
        </ErpFormDialog>
      ) : null}

      <ConfirmDialog
        open={Boolean(deleteId)}
        onOpenChange={(open) => { if (!open && !pending) setDeleteId(null); }}
        title="Delete parent group?"
        description="This is refused while any receivable is still linked."
        confirmLabel={pending ? "Deleting…" : "Delete"}
        confirmVariant="destructive"
        pending={pending}
        onConfirm={remove}
      />
    </div>
  );
}
