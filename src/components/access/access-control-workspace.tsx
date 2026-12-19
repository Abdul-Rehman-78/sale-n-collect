"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Lock } from "lucide-react";
import { toast } from "sonner";
import { getUserAccess, updateUserAccess } from "@/actions/org-permissions";
import { AppHeaderSlot } from "@/components/app-header-slot";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { PERMISSION_CATALOG } from "@/lib/permissions/catalog";
import { moduleLabel } from "@/lib/team-modules";
import {
  accessActionLabel,
  accessMapDiff,
  companyAllowsKey,
  normalizeUserAccessPatch,
} from "@/lib/permissions/user-access";
import { UserTagBadges } from "@/components/users/user-tags";
import { cn } from "@/lib/utils";
import {
  AccessLegend,
  DirtyPill,
  MemberAvatar,
  MobileSaveBar,
  ModuleMatrix,
  ModuleTiles,
  NoMatches,
  PresetBar,
  ReviewSheet,
  SavedToast,
  SearchBox,
  StatCard,
  type AccessMember,
} from "./access-ui";
import {
  PRESETS,
  accessStats,
  buildModules,
  presetValue,
  rowMatches,
  tierOfEntry,
  type AccessMap,
  type PresetId,
} from "./access-model";

export type { AccessMember };

type Props = {
  users: AccessMember[];
  initialUserId: string;
  currentUserId: string;
  canManage: boolean;
  orgPolicies: Record<string, boolean>;
  initialAccess?: Record<string, Record<string, boolean>>;
};

export function AccessControlWorkspace({ users, initialUserId, currentUserId, canManage, orgPolicies, initialAccess }: Props) {
  const [selectedId, setSelectedId] = useState(initialUserId);
  const [saved, setSaved] = useState<Record<string, AccessMap>>(() => initialAccess ?? {});
  const [drafts, setDrafts] = useState<Record<string, AccessMap>>(() => initialAccess ?? {});
  const [query, setQuery] = useState("");
  const [moduleId, setModuleId] = useState<string | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [saving, startSave] = useTransition();

  const modules = useMemo(() => buildModules((key) => companyAllowsKey(key, orgPolicies)), [orgPolicies]);
  const activeModuleId = moduleId && modules.some((m) => m.id === moduleId) ? moduleId : (modules[0]?.id ?? "");

  const selected = users.find((member) => member.id === selectedId) ?? null;
  const isSelf = selected?.id === currentUserId;
  const readOnly = !canManage || isSelf || !selected;
  const draft = selected ? drafts[selected.id] : undefined;

  useEffect(() => {
    if (!selectedId || saved[selectedId]) return;
    let alive = true;
    void getUserAccess(selectedId).then((result) => {
      if (!alive) return;
      if (result.ok) {
        setSaved((prev) => ({ ...prev, [selectedId]: result.access }));
        setDrafts((prev) => ({ ...prev, [selectedId]: result.access }));
      } else toast.error(result.message);
    });
    return () => {
      alive = false;
    };
  }, [selectedId, saved]);

  const allEntries = useMemo(() => modules.flatMap((m) => m.entries), [modules]);

  function stats(map: AccessMap | undefined) {
    return accessStats(map, modules);
  }
  const selStats = stats(draft);
  const total = allEntries.length;
  const sensTotal = useMemo(() => accessStats({}, modules).sensTotal, [modules]);

  function apply(patch: AccessMap) {
    if (!selected || readOnly || !draft) return;
    const id = selected.id;
    setDrafts((prev) => ({ ...prev, [id]: normalizeUserAccessPatch(prev[id] ?? {}, patch) }));
  }

  function applyPreset(preset: PresetId) {
    const patch: AccessMap = {};
    for (const entry of allEntries) patch[entry.key] = presetValue(preset, entry);
    apply(patch);
  }

  function copyFrom(fromId: string) {
    if (!fromId || !selected || readOnly) return;
    const from = drafts[fromId] ?? saved[fromId];
    if (!from) {
      toast.error("Open that teammate once first so their access can load.");
      return;
    }
    const patch: AccessMap = {};
    for (const entry of allEntries) patch[entry.key] = Boolean(from[entry.key]);
    apply(patch);
  }

  const currentPreset = useMemo<PresetId | null>(() => {
    if (!draft) return null;
    return PRESETS.find((p) => allEntries.every((e) => Boolean(draft[e.key]) === presetValue(p.id, e)))?.id ?? null;
  }, [draft, allEntries]);

  /** Pending changes per teammate, restricted to what the company plan allows. */
  const changes = useMemo(() => {
    const allowed = new Set<string>(allEntries.map((e) => e.key));
    const byKey = new Map(PERMISSION_CATALOG.map((e) => [e.key as string, e]));
    return users
      .map((member) => {
        const before = saved[member.id];
        const after = drafts[member.id];
        if (!before || !after) return null;
        const patch = accessMapDiff(before, after);
        const keys = Object.keys(patch).filter((k) => allowed.has(k));
        const removedViews = new Set(keys.filter((k) => byKey.get(k)?.kind === "view" && !patch[k]));
        const items = keys
          .map((key) => {
            const entry = byKey.get(key)!;
            if (entry.kind === "action" && entry.parentViewKey && removedViews.has(entry.parentViewKey)) return null;
            const view = entry.kind === "view" ? entry : byKey.get(entry.parentViewKey ?? "");
            return {
              key,
              granted: patch[key],
              sensitive: entry.kind === "action" && tierOfEntry(entry) === 2,
              what: entry.kind === "view" ? (patch[key] ? "Access" : "All access") : accessActionLabel(entry),
              where: `${moduleLabel(entry.groupId)} › ${view?.label ?? entry.label}`,
            };
          })
          .filter((item): item is NonNullable<typeof item> => item !== null);
        return items.length ? { member, patch: Object.fromEntries(keys.map((k) => [k, patch[k]])), items } : null;
      })
      .filter((g): g is NonNullable<typeof g> => g !== null);
  }, [users, saved, drafts, allEntries]);
  const changeCount = changes.reduce((n, g) => n + g.items.length, 0);
  const dirty = changeCount > 0;
  const changeLabel = `${changeCount} unsaved ${changeCount === 1 ? "change" : "changes"}`;

  function undo(userId: string, key: string) {
    const before = saved[userId];
    if (!before) return;
    setDrafts((prev) => ({ ...prev, [userId]: { ...prev[userId], [key]: Boolean(before[key]) } }));
  }

  function discard() {
    setDrafts({ ...saved });
    setReviewOpen(false);
  }

  function saveAll() {
    const work = changes;
    startSave(async () => {
      let failed = false;
      for (const group of work) {
        const result = await updateUserAccess(group.member.id, group.patch);
        if (result.ok) {
          setSaved((prev) => ({ ...prev, [group.member.id]: drafts[group.member.id] }));
        } else {
          failed = true;
          toast.error(result.message);
        }
      }
      setReviewOpen(false);
      if (!failed) {
        setJustSaved(true);
        window.setTimeout(() => setJustSaved(false), 2600);
      }
    });
  }

  const q = query.trim();
  const shownModules = q ? modules : modules.filter((m) => m.id === activeModuleId);
  const sections = shownModules
    .map((m) => ({ module: m, rows: m.rows.filter((r) => rowMatches(r, m.label, q.toLowerCase())) }))
    .filter((s) => s.rows.length > 0);

  const note = !selected
    ? ""
    : isSelf
      ? "This is your account. Ask another admin to change it."
      : !canManage
        ? "You can view access but not change it."
        : "";

  const ready = Boolean(draft);
  const resultsRef = useRef<HTMLDivElement>(null);

  // Bring the matching results into view when the user searches.
  useEffect(() => {
    if (!q || !ready) return;
    const id = window.setTimeout(() => {
      resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 200);
    return () => window.clearTimeout(id);
  }, [q, ready]);

  const saveProps = {
    label: changeLabel,
    saving,
    onDiscard: discard,
    onReview: () => setReviewOpen(true),
    onSave: saveAll,
  };

  return (
    <div className="flex flex-col gap-6">
      <AppHeaderSlot>
        <div className="flex items-center gap-3">
          {dirty ? <DirtyPill {...saveProps} /> : justSaved ? <SavedToast /> : null}
          <SearchBox query={query} onChange={setQuery} className="w-[260px] max-w-full" autoFocusDesktop />
        </div>
      </AppHeaderSlot>
      <div className="flex flex-col gap-3 md:hidden">
        <SearchBox query={query} onChange={setQuery} className="w-full" inputClassName="h-12" />
      </div>

      <div className="flex flex-col gap-6 xl:flex-row xl:items-start">
        {/* team */}
        <aside className="flex flex-col gap-5 xl:sticky xl:top-0 xl:w-[300px] xl:shrink-0 xl:self-start">
          <section aria-label="Team" className="rounded-3xl bg-card p-3 xl:p-3 xl:pt-5">
            <div className="hidden items-center justify-between px-3 pb-3 xl:flex">
              <h2 className="text-[13px] font-semibold uppercase tracking-wider text-muted-foreground">Team</h2>
              <span className="text-[13px] text-muted-foreground">{users.length} {users.length === 1 ? "person" : "people"}</span>
            </div>
            <div className="scroll-x-hidden flex gap-1 overflow-x-auto xl:flex-col xl:overflow-visible">
              {users.map((member) => {
                const active = member.id === selectedId;
                const s = stats(drafts[member.id]);
                const deg = total && drafts[member.id] ? Math.round((360 * s.on) / total) : 0;
                return (
                  <button
                    key={member.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelectedId(member.id)}
                    className={cn(
                      "flex min-h-14 shrink-0 items-center gap-3 rounded-[18px] px-3 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-forest)] xl:w-full",
                      active ? "bg-[var(--color-lavender,#E2DDFB)] text-[#17201B]" : "hover:bg-muted/60",
                    )}
                  >
                    <MemberAvatar member={member} size={40} className="size-10" />
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5 pr-2 xl:pr-0">
                      <span className="truncate text-[15px] font-semibold">{member.name}</span>
                      <span className={cn("text-[12.5px]", active ? "text-[#4F5B53]" : "text-muted-foreground")}>
                        {member.role === "admin" ? "Admin" : "Staff"}
                      </span>
                    </span>
                    <span
                      aria-hidden
                      className="hidden size-10 shrink-0 items-center justify-center rounded-full xl:flex"
                      style={{ background: `conic-gradient(var(--color-forest) ${deg}deg, #E3E1DA 0)` }}
                    >
                      <span className={cn("flex size-[30px] items-center justify-center rounded-full text-[11px] font-bold", active ? "bg-[var(--color-lavender,#E2DDFB)]" : "bg-card")}>
                        {drafts[member.id] && total ? Math.round((100 * s.on) / total) : "–"}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <AccessLegend />
        </aside>

        {/* workspace */}
        <div className="flex min-w-0 flex-1 flex-col gap-5">
          {/* profile */}
          <section aria-label="Selected teammate" className="flex flex-col gap-5 rounded-3xl bg-card p-5 md:px-7 md:py-6">
            <div className="flex flex-wrap items-center justify-between gap-5">
              <div className="flex w-full min-w-0 items-start gap-4">
                {selected ? <MemberAvatar member={selected} size={64} className="size-14 md:size-16" /> : null}
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <div className="flex flex-wrap items-start gap-2.5">
                    <div className="min-w-0 flex-1 basis-full md:basis-0">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <h2 className="text-xl font-bold tracking-tight md:text-2xl">{selected?.name}</h2>
                        <span className="rounded-full bg-[var(--color-lavender,#E2DDFB)] px-2.5 py-1 text-[12.5px] font-semibold text-[#2F2780]">
                          {selected?.role === "admin" ? "Admin" : "Staff"}
                        </span>
                        <UserTagBadges inline department={selected?.department} roleTags={selected?.roleTags} />
                      </div>
                      {selected?.email ? (
                        <p className="mt-0.5 break-all text-sm leading-snug text-muted-foreground">{selected.email}</p>
                      ) : null}
                    </div>
                    {!readOnly ? (
                      <ErpDropdown
                        aria-label="Copy access from"
                        value=""
                        placeholder="Copy access from…"
                        size="lg"
                        className="w-full md:ms-auto md:w-[220px] md:shrink-0"
                        options={users
                          .filter((member) => member.id !== selectedId)
                          .map((member) => ({
                            value: member.id,
                            label: `${member.name} · ${member.role === "admin" ? "Admin" : "Staff"}`,
                          }))}
                        onChange={copyFrom}
                      />
                    ) : null}
                  </div>
                  {note ? <p className="text-sm leading-snug text-muted-foreground">{note}</p> : null}
                </div>
              </div>

              <div className="flex w-full flex-wrap gap-3 lg:w-auto">
                <StatCard label="Features on" value={selStats.on} total={total} ready={ready} />
                <StatCard label="Sensitive actions" value={selStats.sens} total={sensTotal} tone="warm" ready={ready} />
                <StatCard label="Modules reachable" value={selStats.mods} total={modules.length} tone="violet" ready={ready} />
              </div>
            </div>

            {readOnly && selected ? (
              <div className="flex items-center gap-3 rounded-2xl bg-[#EFEBFD] px-4 py-3.5 text-sm leading-snug text-[#2F2780] dark:bg-[#2F2780]/30 dark:text-[#CFC8FB]">
                <Lock className="size-5 shrink-0" aria-hidden />
                <span>This view is read-only. {isSelf ? "Ask another admin to change your access." : "You need permission to manage access."}</span>
              </div>
            ) : (
              <PresetBar current={currentPreset} ready={ready} onPick={(id) => applyPreset(id as PresetId)} />
            )}
          </section>

          {/* module picker */}
          <ModuleTiles
            modules={modules}
            draft={draft}
            activeId={q ? null : activeModuleId}
            onSelect={(id) => {
              setModuleId(id);
              setQuery("");
            }}
          />

          <div ref={resultsRef} className="flex min-h-[720px] scroll-mt-24 flex-col gap-5 [overflow-anchor:none]">
            {!ready ? (
              <div className="rounded-3xl bg-card p-6 text-sm text-muted-foreground">Loading access…</div>
            ) : sections.length === 0 ? (
              <NoMatches query={query} onClear={() => setQuery("")} />
            ) : (
              sections.map(({ module, rows }) => (
                <ModuleMatrix key={module.id} module={module} rows={rows} draft={draft} readOnly={readOnly} onApply={apply} />
              ))
            )}
          </div>
        </div>
      </div>

      {dirty ? <MobileSaveBar {...saveProps} /> : justSaved ? (
        <div className="pointer-events-none sticky bottom-5 z-20 flex justify-center pb-1 pr-14 md:hidden">
          <SavedToast />
        </div>
      ) : null}

      <ReviewSheet
        open={reviewOpen && dirty}
        onOpenChange={setReviewOpen}
        changeLabel={changeLabel}
        saving={saving}
        onSave={saveAll}
        onUndo={undo}
        groups={changes.map((group) => ({
          id: group.member.id,
          avatar: <MemberAvatar member={group.member} size={30} className="size-[30px]" />,
          name: group.member.name,
          tag: group.member.role === "admin" ? "Admin" : "Staff",
          items: group.items,
        }))}
      />
    </div>
  );
}
