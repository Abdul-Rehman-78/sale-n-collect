"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Building2, Lock, MoreHorizontal, Plus, RotateCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { getCompanyOrgPermissions } from "@/actions/org-permissions";
import { getCompanyPlanPanel, type CompanyPlanPanel } from "@/actions/plans";
import {
  getCompanyMemberAccessMapForSuperadmin,
  listCompanyTeamInvitationsForSuperadmin,
  listCompanyUsers,
  resendCompanyInvitationForSuperadmin,
  revokeCompanyInvitationForSuperadmin,
  saveCompanyFeaturesForSuperadmin,
  setCompanyUserActiveForSuperadmin,
  updateCompanyAdminAccessForSuperadmin,
  type CompanyAdminAccessView,
} from "@/actions/superadmin-company-access";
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
  type ReviewGroup,
} from "@/components/access/access-ui";
import {
  PRESETS,
  accessStats,
  buildModules,
  presetValue,
  rowMatches,
  tierOfEntry,
  type AccessMap,
  type PresetId,
} from "@/components/access/access-model";
import { CompanyAdminAccessPanel } from "@/components/superadmin/company-admin-access/company-admin-access-panel";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { ONBOARD_SEAT_FULL_MESSAGE } from "@/lib/onboard-teammate-validation";
import { normalizeOrgPermissionPatch } from "@/lib/permissions/org-update-rules";
import { PERMISSION_CATALOG } from "@/lib/permissions/catalog";
import {
  accessActionLabel,
  accessMapDiff,
  companyAllowsKey,
  normalizeUserAccessPatch,
} from "@/lib/permissions/user-access";
import { moduleLabel, normalizeAvailableModuleIds, orgPolicyPatchForModules } from "@/lib/team-modules";
import type { UserInvitationView } from "@/lib/user-invitations";
import { CompanyAvatar } from "@/components/superadmin/company-avatar";
import { UserTagBadges } from "@/components/users/user-tags";
import { filterCompanyTeamRows, sortCompanyTeamRows } from "@/lib/company-admin-scope";
import { cn } from "@/lib/utils";
import { InviteAdminDialog, ResetPasswordDialog } from "./admin-dialogs";
import { ChangePlanDialog, TeamCapCard, limitText, PRESET_TOTAL } from "./plan-controls";

export type CompanyTeamMemberRow = AccessMember & { active: boolean };
export type CompanyAdminRow = CompanyTeamMemberRow;

type Props = {
  tenantId: string;
  companyName: string;
  avatarIndex: number;
  initialMembers: CompanyTeamMemberRow[];
  initialInvites: UserInvitationView[];
  initialOrgPolicies: Record<string, boolean>;
  initialPanel: CompanyPlanPanel;
  initialAccess: Record<string, AccessMap>;
  adminAccess: CompanyAdminAccessView | { ok: false; message: string };
};

type Scope = "company" | string;
type StatusFilter = "active" | "suspended" | "pending";

const COMPANY_PRESETS = [
  { id: "plan", label: "Match plan" },
  { id: "all", label: "Enable all" },
  { id: "none", label: "Disable all" },
] as const;

const CHILDREN_BY_VIEW = new Map<string, string[]>();
for (const entry of PERMISSION_CATALOG) {
  if (entry.parentViewKey) {
    const list = CHILDREN_BY_VIEW.get(entry.parentViewKey) ?? [];
    list.push(entry.key as string);
    CHILDREN_BY_VIEW.set(entry.parentViewKey, list);
  }
}
const ENTRY_BY_KEY = new Map(PERMISSION_CATALOG.map((e) => [e.key as string, e]));

function formatExpiry(value: string) {
  return value?.trim().slice(0, 10) || "";
}

function reviewItems(
  before: AccessMap,
  after: AccessMap,
  allowed: Set<string>,
  impactFor?: (key: string) => number,
) {
  const patch = accessMapDiff(before, after);
  const keys = Object.keys(patch).filter((k) => allowed.has(k));
  const removedViews = new Set(keys.filter((k) => ENTRY_BY_KEY.get(k)?.kind === "view" && !patch[k]));
  const items = keys
    .map((key) => {
      const entry = ENTRY_BY_KEY.get(key)!;
      if (entry.kind === "action" && entry.parentViewKey && removedViews.has(entry.parentViewKey)) return null;
      const view = entry.kind === "view" ? entry : ENTRY_BY_KEY.get(entry.parentViewKey ?? "");
      const lost = !patch[key] && impactFor ? impactFor(key) : 0;
      return {
        key,
        granted: patch[key],
        sensitive: entry.kind === "action" && tierOfEntry(entry) === 2,
        what: entry.kind === "view" ? (patch[key] ? "Access" : "All access") : accessActionLabel(entry),
        where: `${moduleLabel(entry.groupId)} › ${view?.label ?? entry.label}`,
        impact: lost > 0 ? `${lost} ${lost === 1 ? "teammate loses" : "teammates lose"} this` : undefined,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);
  return { patch: Object.fromEntries(keys.map((k) => [k, patch[k]])), items };
}

export function CompanyAccessWorkspace({
  tenantId,
  companyName,
  avatarIndex,
  initialMembers,
  initialInvites,
  initialOrgPolicies,
  initialPanel,
  initialAccess,
  adminAccess,
}: Props) {
  const [members, setMembers] = useState(initialMembers);
  const [invites, setInvites] = useState(initialInvites);
  const [panel, setPanel] = useState(initialPanel);
  const [orgSaved, setOrgSaved] = useState<AccessMap>(initialOrgPolicies);
  const [orgDraft, setOrgDraft] = useState<AccessMap>(initialOrgPolicies);
  const [accessSaved, setAccessSaved] = useState<Record<string, AccessMap>>(initialAccess);
  const [accessDrafts, setAccessDrafts] = useState<Record<string, AccessMap>>(initialAccess);

  const [scope, setScope] = useState<Scope>("company");
  const [status, setStatus] = useState<StatusFilter>("active");
  const [query, setQuery] = useState("");
  const [moduleId, setModuleId] = useState<string | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [saving, startSave] = useTransition();
  const [busy, startBusy] = useTransition();

  const [planOpen, setPlanOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  // Arriving from "New company" (?invite=1): draw attention to the Invite admin button.
  const [inviteHighlight, setInviteHighlight] = useState(false);
  const inviteButtonRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("invite") !== "1") return;
    setInviteHighlight(true);
    inviteButtonRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
    const url = new URL(window.location.href);
    url.searchParams.delete("invite");
    window.history.replaceState(window.history.state, "", url);
    const timer = window.setTimeout(() => setInviteHighlight(false), 12000);
    return () => window.clearTimeout(timer);
  }, []);
  const [resetTarget, setResetTarget] = useState<{ id: string; email: string } | null>(null);
  const [activeConfirm, setActiveConfirm] = useState<{ user: CompanyTeamMemberRow; next: boolean } | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<UserInvitationView | null>(null);

  const modules = useMemo(() => buildModules(), []);
  const allEntries = useMemo(() => modules.flatMap((m) => m.entries), [modules]);
  const isLocked = useCallback((key: string) => !companyAllowsKey(key, orgDraft), [orgDraft]);

  const admins = useMemo(() => members.filter((m) => m.role === "admin"), [members]);
  const activeMembers = useMemo(() => members.filter((m) => m.active), [members]);
  const suspendedMembers = useMemo(() => members.filter((m) => !m.active), [members]);
  const activeAdmins = useMemo(() => activeMembers.filter((m) => m.role === "admin"), [activeMembers]);
  const activeStaff = useMemo(() => activeMembers.filter((m) => m.role === "staff"), [activeMembers]);

  const selectedMember = scope === "company" ? null : (members.find((m) => m.id === scope) ?? null);
  const inCompany = scope === "company" || !selectedMember;
  const isSelectedStaff = !inCompany && selectedMember.role === "staff";
  const isSelectedAdmin = !inCompany && selectedMember.role === "admin";
  const draft = inCompany ? orgDraft : accessDrafts[selectedMember.id];

  const activeModuleId = moduleId && modules.some((m) => m.id === moduleId) ? moduleId : (modules[0]?.id ?? "");

  // Load a newly listed teammate's access the first time they are opened.
  useEffect(() => {
    if (!selectedMember || accessSaved[selectedMember.id]) return;
    const id = selectedMember.id;
    let alive = true;
    void getCompanyMemberAccessMapForSuperadmin(tenantId, id).then((result) => {
      if (!alive) return;
      if (result.ok) {
        setAccessSaved((prev) => ({ ...prev, [id]: result.access }));
        setAccessDrafts((prev) => ({ ...prev, [id]: result.access }));
      } else toast.error(result.message);
    });
    return () => {
      alive = false;
    };
  }, [selectedMember, accessSaved, tenantId]);

  /* ------------------------------------------------------------------ stats */

  const orgStats = accessStats(orgDraft, modules);
  const sensTotal = orgStats.sensTotal;
  const memberStats = (id: string) => accessStats(accessDrafts[id], modules, isLocked);
  const selStats = inCompany ? orgStats : memberStats(selectedMember.id);

  /* ------------------------------------------------------------------ editing */

  function apply(patch: AccessMap) {
    if (inCompany) {
      setOrgDraft((prev) => normalizeOrgPermissionPatch(prev, patch));
    } else if (isSelectedAdmin && selectedMember && accessDrafts[selectedMember.id]) {
      const id = selectedMember.id;
      const allowedPatch: AccessMap = {};
      for (const [key, value] of Object.entries(patch)) if (!isLocked(key)) allowedPatch[key] = value;
      setAccessDrafts((prev) => ({ ...prev, [id]: normalizeUserAccessPatch(prev[id] ?? {}, allowedPatch) }));
    }
  }

  function applyCompanyPreset(id: string) {
    const planKeys = panel.plan ? orgPolicyPatchForModules(panel.plan.moduleIds) : null;
    const patch: AccessMap = {};
    for (const entry of allEntries) {
      const key = entry.key as string;
      patch[key] = id === "all" ? true : id === "none" ? false : Boolean(planKeys?.[key]);
    }
    setOrgDraft((prev) => normalizeOrgPermissionPatch(prev, patch));
  }

  function applyAdminPreset(preset: PresetId) {
    if (!isSelectedAdmin || !selectedMember) return;
    const patch: AccessMap = {};
    for (const entry of allEntries) if (!isLocked(entry.key)) patch[entry.key] = presetValue(preset, entry);
    apply(patch);
  }

  function copyFrom(fromId: string) {
    if (!fromId || !isSelectedAdmin || !selectedMember) return;
    const from = accessDrafts[fromId] ?? accessSaved[fromId];
    if (!from) {
      toast.error("Open that admin once first so their access can load.");
      return;
    }
    const patch: AccessMap = {};
    for (const entry of allEntries) if (!isLocked(entry.key)) patch[entry.key] = Boolean(from[entry.key]);
    apply(patch);
  }

  const currentCompanyPreset = useMemo<string | null>(() => {
    if (allEntries.every((e) => orgDraft[e.key])) return "all";
    if (allEntries.every((e) => !orgDraft[e.key])) return "none";
    if (panel.plan) {
      const planKeys = orgPolicyPatchForModules(panel.plan.moduleIds);
      if (allEntries.every((e) => Boolean(orgDraft[e.key]) === Boolean(planKeys[e.key]))) return "plan";
    }
    return null;
  }, [orgDraft, allEntries, panel.plan]);

  const currentAdminPreset = useMemo<PresetId | null>(() => {
    if (!draft || !isSelectedAdmin) return null;
    const open = allEntries.filter((e) => !isLocked(e.key));
    return PRESETS.find((p) => open.every((e) => Boolean(draft[e.key]) === presetValue(p.id, e)))?.id ?? null;
  }, [draft, isSelectedAdmin, allEntries, isLocked]);

  /* ------------------------------------------------------------------ pending changes */

  const orgChange = useMemo(() => {
    const allowed = new Set<string>(allEntries.map((e) => e.key));
    const impactFor = (key: string) =>
      activeMembers.filter((m) => accessSaved[m.id]?.[key] && companyAllowsKey(key, orgSaved)).length;
    return reviewItems(orgSaved, orgDraft, allowed, impactFor);
  }, [orgSaved, orgDraft, allEntries, activeMembers, accessSaved]);

  const adminChanges = useMemo(() => {
    const allowed = new Set<string>(allEntries.filter((e) => companyAllowsKey(e.key, orgDraft)).map((e) => e.key));
    return admins
      .map((member) => {
        const before = accessSaved[member.id];
        const after = accessDrafts[member.id];
        if (!before || !after) return null;
        const result = reviewItems(before, after, allowed);
        return result.items.length ? { member, ...result } : null;
      })
      .filter((g): g is NonNullable<typeof g> => g !== null);
  }, [admins, accessSaved, accessDrafts, allEntries, orgDraft]);

  const changeCount = orgChange.items.length + adminChanges.reduce((n, g) => n + g.items.length, 0);
  const dirty = changeCount > 0;
  const changeLabel = `${changeCount} unsaved ${changeCount === 1 ? "change" : "changes"}`;

  function restore(group: string, key: string) {
    const keys = [key, ...(CHILDREN_BY_VIEW.get(key) ?? [])];
    if (group === "company") {
      setOrgDraft((prev) => ({ ...prev, ...Object.fromEntries(keys.map((k) => [k, Boolean(orgSaved[k])])) }));
    } else {
      const before = accessSaved[group];
      if (!before) return;
      setAccessDrafts((prev) => ({
        ...prev,
        [group]: { ...prev[group], ...Object.fromEntries(keys.map((k) => [k, Boolean(before[k])])) },
      }));
    }
  }

  function discard() {
    setOrgDraft({ ...orgSaved });
    setAccessDrafts({ ...accessSaved });
    setReviewOpen(false);
  }

  function saveAll() {
    const orgWork = orgChange;
    const adminWork = adminChanges;
    startSave(async () => {
      let failed = false;
      if (orgWork.items.length) {
        const result = await saveCompanyFeaturesForSuperadmin(tenantId, orgWork.patch);
        if (result.ok) setOrgSaved({ ...orgDraft });
        else {
          failed = true;
          toast.error(result.message);
        }
      }
      // Admin edits depend on the company having the feature, so they wait for the company save.
      if (!failed) {
        for (const group of adminWork) {
          const result = await updateCompanyAdminAccessForSuperadmin(tenantId, group.member.id, group.patch);
          if (result.ok) setAccessSaved((prev) => ({ ...prev, [group.member.id]: accessDrafts[group.member.id] }));
          else {
            failed = true;
            toast.error(result.message);
          }
        }
      }
      setReviewOpen(false);
      if (!failed) {
        setJustSaved(true);
        window.setTimeout(() => setJustSaved(false), 2600);
      }
    });
  }

  /* ------------------------------------------------------------------ team actions */

  async function reloadMembers() {
    const rows = await listCompanyUsers(tenantId);
    setMembers(
      sortCompanyTeamRows(filterCompanyTeamRows(rows)).map((row) => ({
        id: row.id,
        name: row.name,
        email: row.email,
        role: row.role as "admin" | "staff",
        department: row.department,
        roleTags: row.roleTags,
        avatarStyle: row.avatarStyle,
        avatar: row.avatar ?? null,
        active: row.active,
      })),
    );
  }

  async function reloadInvites() {
    setInvites(await listCompanyTeamInvitationsForSuperadmin(tenantId));
  }

  async function reloadPlan() {
    const [panelNext, org] = await Promise.all([getCompanyPlanPanel(tenantId), getCompanyOrgPermissions(tenantId)]);
    setPanel(panelNext);
    if (org.ok) {
      setOrgSaved(org.policies);
      setOrgDraft(org.policies);
    }
  }

  function confirmToggleActive() {
    if (!activeConfirm || activeConfirm.user.role !== "admin") return;
    const { user, next } = activeConfirm;
    startBusy(async () => {
      const result = await setCompanyUserActiveForSuperadmin(tenantId, user.id, next);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success(next ? "Admin reactivated" : "Admin suspended");
      setActiveConfirm(null);
      await Promise.all([reloadMembers(), getCompanyPlanPanel(tenantId).then(setPanel)]);
    });
  }

  function confirmRevoke() {
    if (!revokeTarget || revokeTarget.role !== "admin") return;
    const target = revokeTarget;
    startBusy(async () => {
      const result = await revokeCompanyInvitationForSuperadmin(tenantId, target.id);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success("Invitation revoked");
      setRevokeTarget(null);
      await Promise.all([reloadInvites(), getCompanyPlanPanel(tenantId).then(setPanel)]);
    });
  }

  function resend(row: UserInvitationView) {
    if (row.role !== "admin") return;
    startBusy(async () => {
      const result = await resendCompanyInvitationForSuperadmin(tenantId, row.id);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success("Invitation resent", {
        action: {
          label: "Copy link",
          onClick: () => void navigator.clipboard.writeText(result.acceptUrl).then(() => toast.success("Link copied")),
        },
      });
      await reloadInvites();
    });
  }

  /* ------------------------------------------------------------------ derived view */

  const q = query.trim();
  const shownModules = q ? modules : modules.filter((m) => m.id === activeModuleId);
  const sections = shownModules
    .map((m) => ({ module: m, rows: m.rows.filter((r) => rowMatches(r, m.label, q.toLowerCase())) }))
    .filter((s) => s.rows.length > 0);

  const pendingInvites = invites.filter((i) => i.status === "pending");
  const listed = status === "active" ? activeMembers : status === "suspended" ? suspendedMembers : [];
  const listedAdmins = listed.filter((m) => m.role === "admin");
  const listedStaff = listed.filter((m) => m.role === "staff");
  const seats = panel.seats;
  const seatsFull = seats.limit !== null && seats.used >= seats.limit;
  const seatPct = seats.limit ? Math.min(100, Math.round((100 * seats.used) / seats.limit)) : 0;

  const orgPct = orgStats.total ? Math.round((100 * orgStats.on) / orgStats.total) : 0;
  const ready = Boolean(draft);
  const resultsRef = useRef<HTMLDivElement>(null);
  const topRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!q || !ready) return;
    const id = window.setTimeout(() => resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 200);
    return () => window.clearTimeout(id);
  }, [q, ready]);

  function unlockForCompany(id: string) {
    setScope("company");
    setModuleId(id);
    setQuery("");
    window.setTimeout(() => topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    toast.message("Switch the feature on for the company, then save.");
  }

  const reviewGroups: ReviewGroup[] = [
    ...(orgChange.items.length
      ? [
          {
            id: "company",
            avatar: (
              <CompanyAvatar index={avatarIndex} name={companyName} className="size-[30px] text-[11px]" />
            ),
            name: companyName,
            tag: "Company features",
            items: orgChange.items,
          },
        ]
      : []),
    ...adminChanges.map((group) => ({
      id: group.member.id,
      avatar: <MemberAvatar member={group.member} size={30} className="size-[30px]" />,
      name: group.member.name,
      tag: "Admin",
      items: group.items,
    })),
  ];

  const saveProps = {
    label: changeLabel,
    saving,
    onDiscard: discard,
    onReview: () => setReviewOpen(true),
    onSave: saveAll,
  };

  const note = inCompany
    ? ""
    : isSelectedStaff
      ? selectedMember.active
        ? "Staff accounts and access are managed by the company admin."
        : "This staff member is suspended and cannot sign in. Staff accounts and access are managed by the company admin."
      : !selectedMember.active
        ? "This admin is suspended and cannot sign in."
        : "Admins start with everything the company has. Switch a feature off to restrict it.";

  const RING = "conic-gradient(var(--color-forest) {deg}deg, #E3E1DA 0)";
  const ring = (pct: number) => RING.replace("{deg}", String(Math.round(3.6 * pct)));

  function renderMemberButton(member: CompanyTeamMemberRow) {
    const active = member.id === scope;
    const s = memberStats(member.id);
    const loaded = Boolean(accessDrafts[member.id]);
    const pct = loaded && s.total ? Math.round((100 * s.on) / s.total) : 0;
    const isStaff = member.role === "staff";
    return (
      <button
        key={member.id}
        type="button"
        aria-pressed={active}
        onClick={() => setScope(member.id)}
        className={cn(
          "flex min-h-14 shrink-0 items-center gap-3 rounded-[18px] px-3 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-forest)] xl:w-full",
          active ? "bg-[var(--color-lavender,#E2DDFB)] text-[#17201B]" : "hover:bg-muted/60",
          !member.active && "opacity-70",
        )}
      >
        <MemberAvatar member={member} size={40} className="size-10" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5 pr-2 xl:pr-0">
          <span className="truncate text-[15px] font-semibold">{member.name}</span>
          {isStaff ? (
            <span className={cn("inline-flex items-center gap-1 truncate text-[12.5px]", active ? "text-[#4F5B53]" : "text-muted-foreground")}>
              <Lock className="size-3 shrink-0" aria-hidden />
              <span className="truncate">{member.active ? "Staff" : "Staff · Suspended"}</span>
            </span>
          ) : (
            <span className={cn("truncate text-[12.5px]", active ? "text-[#4F5B53]" : "text-muted-foreground")}>
              {member.active ? "Admin" : "Admin · Suspended"}
            </span>
          )}
          <span
            title={member.email}
            className={cn("truncate text-[11.5px] leading-tight", active ? "text-[#4F5B53]/80" : "text-muted-foreground/80")}
          >
            {member.email}
          </span>
        </span>
        <span aria-hidden className="hidden size-10 shrink-0 items-center justify-center rounded-full xl:flex" style={{ background: ring(pct) }}>
          <span className={cn("flex size-[30px] items-center justify-center rounded-full text-[11px] font-bold", active ? "bg-[var(--color-lavender,#E2DDFB)]" : "bg-card")}>
            {loaded && s.total ? pct : "–"}
          </span>
        </span>
      </button>
    );
  }

  return (
    <div ref={topRef} className="flex scroll-mt-24 flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SearchBox query={query} onChange={setQuery} className="w-full md:w-[320px]" />
        {dirty ? (
          <div className="hidden md:block">
            <DirtyPill {...saveProps} />
          </div>
        ) : null}
      </div>
      {justSaved && !dirty ? <SavedToast /> : null}

      <div className="flex flex-col gap-6 xl:flex-row xl:items-start">
        {/* rail */}
        <aside className="flex flex-col gap-5 xl:sticky xl:top-0 xl:w-[300px] xl:shrink-0 xl:self-start">
          <section aria-label="Team" className="rounded-3xl bg-card p-3 xl:pt-5">
            <div className="hidden items-center justify-between px-3 pb-3 xl:flex">
              <h2 className="text-[13px] font-semibold uppercase tracking-wider text-muted-foreground">Team</h2>
              <span className="text-[13px] tabular-nums text-muted-foreground">
                {activeAdmins.length} {activeAdmins.length === 1 ? "admin" : "admins"}
                {activeStaff.length > 0 ? ` · ${activeStaff.length} staff` : ""}
              </span>
            </div>

            <div className="scroll-x-hidden flex gap-1 overflow-x-auto xl:flex-col xl:overflow-visible">
              <button
                type="button"
                aria-pressed={inCompany}
                onClick={() => setScope("company")}
                className={cn(
                  "flex min-h-14 shrink-0 items-center gap-3 rounded-[18px] px-3 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-forest)] xl:w-full",
                  inCompany ? "bg-[var(--color-lavender,#E2DDFB)] text-[#17201B]" : "hover:bg-muted/60",
                )}
              >
                <CompanyAvatar index={avatarIndex} name={companyName} className="size-10 text-[14px]" />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5 pr-2 xl:pr-0">
                  <span className="truncate text-[15px] font-semibold">Company</span>
                  <span className={cn("truncate text-[12.5px]", inCompany ? "text-[#4F5B53]" : "text-muted-foreground")}>
                    {panel.plan?.name ?? "No plan"}
                  </span>
                </span>
                <span aria-hidden className="hidden size-10 shrink-0 items-center justify-center rounded-full xl:flex" style={{ background: ring(orgPct) }}>
                  <span className={cn("flex size-[30px] items-center justify-center rounded-full text-[11px] font-bold", inCompany ? "bg-[var(--color-lavender,#E2DDFB)]" : "bg-card")}>
                    {orgPct}
                  </span>
                </span>
              </button>
            </div>

            <div className="mt-3 flex gap-1 rounded-full bg-muted/60 p-1" role="tablist" aria-label="Team status">
              {(
                [
                  { id: "active", label: "Active", n: activeMembers.length },
                  { id: "suspended", label: "Suspended", n: suspendedMembers.length },
                  { id: "pending", label: "Invites", n: pendingInvites.length },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={status === tab.id}
                  onClick={() => setStatus(tab.id)}
                  className={cn(
                    "h-9 flex-1 whitespace-nowrap rounded-full px-1.5 text-[12.5px] font-semibold transition-colors",
                    status === tab.id ? "bg-card shadow-sm" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {tab.label} <span className="tabular-nums">{tab.n}</span>
                </button>
              ))}
            </div>

            <div className="scroll-x-hidden mt-2 flex gap-1 overflow-x-auto xl:max-h-[380px] xl:flex-col xl:overflow-x-visible xl:overflow-y-auto">
              {status !== "pending" && listed.length === 0 ? (
                <p className="px-3 py-4 text-sm text-muted-foreground">
                  {status === "active" ? "No active team members yet." : "No suspended team members."}
                </p>
              ) : null}
              {status !== "pending" ? (
                <>
                  {listedAdmins.map(renderMemberButton)}
                  {listedStaff.length > 0 ? (
                    <>
                      <div
                        className={cn(
                          "hidden items-center justify-between px-3 pb-1 xl:flex",
                          listedAdmins.length > 0 && "mt-2 border-t border-[var(--color-border-subtle)] pt-3",
                        )}
                      >
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Staff</span>
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                          <Lock className="size-3" aria-hidden />
                          Read-only
                        </span>
                      </div>
                      {listedStaff.map(renderMemberButton)}
                    </>
                  ) : null}
                </>
              ) : null}

              {status === "pending" && pendingInvites.length === 0 ? (
                <p className="px-3 py-4 text-sm text-muted-foreground">No pending invitations.</p>
              ) : null}
              {status === "pending"
                ? pendingInvites.map((row) => (
                    <div key={row.id} className="flex min-h-14 shrink-0 flex-col gap-2 rounded-[18px] bg-muted/40 px-3 py-2.5 xl:w-full">
                      <div className="flex items-center justify-between gap-2">
                        <span className="min-w-0 truncate text-[14.5px] font-semibold">{row.email}</span>
                        <span
                          className={cn(
                            "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold",
                            row.role === "admin"
                              ? "bg-[var(--color-lavender,#E2DDFB)] text-[#2F2780]"
                              : "bg-muted text-muted-foreground",
                          )}
                        >
                          {row.role === "admin" ? "Admin" : "Staff"}
                        </span>
                      </div>
                      <span className="flex items-center justify-between gap-2">
                        <span className="text-[12.5px] text-muted-foreground">
                          {row.expired ? "Expired" : `Expires ${formatExpiry(row.expiresAt)}`}
                        </span>
                        {row.role === "admin" ? (
                          <span className="flex gap-1">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => resend(row)}
                              aria-label={`Resend invitation to ${row.email}`}
                              className="flex size-9 items-center justify-center rounded-full border border-[var(--color-border-subtle)] bg-card hover:bg-muted/60 disabled:opacity-60"
                            >
                              <RotateCw className="size-4" aria-hidden />
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setRevokeTarget(row)}
                              aria-label={`Revoke invitation for ${row.email}`}
                              className="flex size-9 items-center justify-center rounded-full border border-[var(--color-border-subtle)] bg-card text-destructive hover:bg-muted/60 disabled:opacity-60"
                            >
                              <Trash2 className="size-4" aria-hidden />
                            </button>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[12px] font-medium text-muted-foreground">
                            <Lock className="size-3" aria-hidden />
                            Read-only
                          </span>
                        )}
                      </span>
                    </div>
                  ))
                : null}
            </div>

            <div className="mt-3 flex flex-col gap-3 border-t border-[var(--color-border-subtle)] px-2 pb-1 pt-4">
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-[12.5px]">
                  <span className="text-muted-foreground">Team seats</span>
                  <span className="font-semibold tabular-nums">
                    {seats.limit === null ? `${seats.used} · unlimited` : `${seats.used} of ${seats.limit}`}
                    {seats.pendingInvites > 0 ? ` · ${seats.pendingInvites} pending` : ""}
                  </span>
                </div>
                <span className="block h-1.5 overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
                  <span
                    className={cn("block h-full rounded-full transition-[width]", seatsFull ? "bg-[#B4530B]" : "bg-[var(--color-forest)]")}
                    style={{ width: seats.limit === null ? "8%" : `${seatPct}%` }}
                  />
                </span>
              </div>
              <Button
                ref={inviteButtonRef}
                type="button"
                className={cn(
                  "min-h-11 rounded-full",
                  inviteHighlight && "animate-pulse ring-4 ring-[var(--color-lime)] ring-offset-2 ring-offset-card",
                )}
                disabled={seatsFull}
                onClick={() => {
                  setInviteHighlight(false);
                  setInviteOpen(true);
                }}
              >
                <Plus className="size-4" aria-hidden /> Invite admin
              </Button>
              {seatsFull ? (
                <p className="text-[12.5px] leading-snug text-muted-foreground">
                  {ONBOARD_SEAT_FULL_MESSAGE} Raise the cap under Company.
                </p>
              ) : null}
            </div>
          </section>

          <AccessLegend offTitle="Off for the company" offHint="Turn it on under Company first" />
        </aside>

        {/* workspace */}
        <div className="flex min-w-0 flex-1 flex-col gap-5">
          <section
            aria-label={inCompany ? "Company" : isSelectedStaff ? "Selected staff member" : "Selected admin"}
            className="flex flex-col gap-5 rounded-3xl bg-card p-5 md:px-7 md:py-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-5">
              <div className="flex min-w-0 items-center gap-4">
                {inCompany ? (
                  <CompanyAvatar index={avatarIndex} name={companyName} className="size-14 text-xl md:size-16 md:text-2xl" />
                ) : (
                  <MemberAvatar member={selectedMember} size={64} className="size-14 md:size-16" />
                )}
                <div className="flex min-w-0 flex-col gap-1.5">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h2 className="text-xl font-bold tracking-tight md:text-2xl">{inCompany ? companyName : selectedMember.name}</h2>
                    {inCompany ? (
                      <span className="rounded-full bg-[var(--color-lavender,#E2DDFB)] px-2.5 py-1 text-[12.5px] font-semibold text-[#2F2780]">
                        {panel.plan?.name ?? "No plan"}
                      </span>
                    ) : isSelectedStaff ? (
                      <>
                        <span className="rounded-full bg-[var(--color-lavender,#E2DDFB)] px-2.5 py-1 text-[12.5px] font-semibold text-[#2F2780]">
                          Staff
                        </span>
                        {!selectedMember.active ? (
                          <span className="rounded-full bg-muted px-2.5 py-1 text-[12.5px] font-semibold text-muted-foreground">
                            Suspended
                          </span>
                        ) : null}
                        <span className="inline-flex items-center gap-1 rounded-full border border-[var(--color-border-subtle)] bg-muted/40 px-2.5 py-1 text-[12px] font-semibold text-muted-foreground">
                          <Lock className="size-3" aria-hidden />
                          Read-only
                        </span>
                      </>
                    ) : (
                      <span className="rounded-full bg-[var(--color-lavender,#E2DDFB)] px-2.5 py-1 text-[12.5px] font-semibold text-[#2F2780]">
                        {selectedMember.active ? "Admin" : "Suspended"}
                      </span>
                    )}
                    {!inCompany ? (
                      <UserTagBadges inline department={selectedMember.department} roleTags={selectedMember.roleTags} />
                    ) : null}
                  </div>
                  <p className="max-w-sm text-sm leading-snug text-muted-foreground">
                    {inCompany
                      ? panel.plan
                        ? `${normalizeAvailableModuleIds(panel.plan.moduleIds).length}/${PRESET_TOTAL} modules · ${panel.plan.maxTeamMembers === null ? "unlimited teammates" : `up to ${panel.plan.maxTeamMembers} teammates`}`
                        : "All modules allowed and no team cap until a plan is assigned."
                      : selectedMember.email}
                  </p>
                </div>
              </div>

              {inCompany || isSelectedAdmin ? (
                <div className={cn("flex flex-wrap items-center gap-2", isSelectedAdmin && "w-full md:ms-auto md:w-auto md:shrink-0 md:flex-nowrap")}>
                  {isSelectedAdmin ? (
                    <ErpDropdown
                      aria-label="Copy access from"
                      value=""
                      placeholder="Copy access from…"
                      size="lg"
                      className="min-w-0 flex-1 md:w-[220px] md:flex-none"
                      options={admins
                        .filter((member) => member.id !== selectedMember.id)
                        .map((member) => ({ value: member.id, label: member.name }))}
                      onChange={copyFrom}
                    />
                  ) : null}
                  {inCompany ? (
                    <Button
                      type="button"
                      className="min-h-11 rounded-full"
                      disabled={dirty}
                      title={dirty ? "Save or discard your changes first" : undefined}
                      onClick={() => setPlanOpen(true)}
                    >
                      Change plan
                    </Button>
                  ) : (
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        aria-label={`Actions for ${selectedMember.name}`}
                        className="flex size-11 items-center justify-center rounded-full border border-[var(--color-border-subtle)] bg-card hover:bg-muted/60"
                      >
                        <MoreHorizontal className="size-5" aria-hidden />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => setResetTarget({ id: selectedMember.id, email: selectedMember.email })}>
                          Reset password
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          variant={selectedMember.active ? "destructive" : undefined}
                          onClick={() => setActiveConfirm({ user: selectedMember, next: !selectedMember.active })}
                        >
                          {selectedMember.active ? "Suspend" : "Reactivate"}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </div>
              ) : null}
            </div>

            <div className="flex w-full flex-wrap gap-3">
              <StatCard label="Features on" value={selStats.on} total={selStats.total} ready={ready} />
              <StatCard label="Sensitive actions" value={selStats.sens} total={inCompany ? sensTotal : selStats.sensTotal} tone="warm" ready={ready} />
              {inCompany ? (
                <>
                  <div className="flex min-w-[140px] flex-1 flex-col gap-2 rounded-[18px] bg-muted/60 px-4 py-3.5 lg:w-[170px] lg:flex-none">
                    <span className="text-[12.5px] text-muted-foreground">Team seats</span>
                    <span className="text-2xl font-bold tracking-tight tabular-nums">
                      {seats.used}
                      <span className="text-sm font-medium text-muted-foreground"> / {seats.limit ?? "∞"}</span>
                    </span>
                    <span className="text-[12.5px] text-muted-foreground">{seats.pendingInvites} pending</span>
                  </div>
                  <div className="flex min-w-[140px] flex-1 flex-col gap-2 rounded-[18px] bg-muted/60 px-4 py-3.5 lg:w-[170px] lg:flex-none">
                    <span className="text-[12.5px] text-muted-foreground">Emails · AI per day</span>
                    <span className="text-[15px] font-bold leading-tight tabular-nums">
                      {panel.plan ? limitText(panel.plan.dailyManualEmailLimit) : "Unlimited"}
                      <span className="font-medium text-muted-foreground"> · </span>
                      {panel.plan ? limitText(panel.plan.dailyAiQuestionLimit) : "—"}
                    </span>
                    <span className="text-[12.5px] text-muted-foreground">manual · questions</span>
                  </div>
                </>
              ) : (
                <StatCard label="Modules reachable" value={selStats.mods} total={selStats.modTotal} tone="violet" ready={ready} />
              )}
            </div>

            <div
              className={cn(
                "flex items-center gap-3 rounded-2xl px-4 py-3 text-sm leading-snug",
                inCompany || isSelectedStaff
                  ? "bg-[#EFEBFD] text-[#2F2780] dark:bg-[#2F2780]/30 dark:text-[#CFC8FB]"
                  : "bg-muted/60 text-foreground",
              )}
            >
              {inCompany ? <Building2 className="size-5 shrink-0" aria-hidden /> : <Lock className="size-5 shrink-0" aria-hidden />}
              <span>
                {inCompany
                  ? activeStaff.length > 0
                    ? `Company-wide: what you switch here is the most any of the ${activeMembers.length} active teammates (${activeAdmins.length} ${activeAdmins.length === 1 ? "admin" : "admins"}, ${activeStaff.length} staff) can use.`
                    : `Company-wide: what you switch here is the most any of the ${activeAdmins.length} active ${activeAdmins.length === 1 ? "admin" : "admins"} can use.`
                  : isSelectedStaff
                    ? `Read-only view for ${selectedMember.name}. ${note}`
                    : `Only for ${selectedMember.name}. ${note}`}
              </span>
            </div>

            {inCompany ? (
              <PresetBar presets={COMPANY_PRESETS.filter((p) => p.id !== "plan" || panel.plan)} current={currentCompanyPreset} ready={ready} onPick={applyCompanyPreset} />
            ) : isSelectedAdmin ? (
              <PresetBar current={currentAdminPreset} ready={ready} onPick={(id) => applyAdminPreset(id as PresetId)} />
            ) : null}
          </section>


          <ModuleTiles
            modules={modules}
            draft={draft}
            activeId={q ? null : activeModuleId}
            isLocked={inCompany ? undefined : isLocked}
            onSelect={(id) => {
              setModuleId(id);
              setQuery("");
            }}
          />

          <div ref={resultsRef} className="flex scroll-mt-24 flex-col gap-5 [overflow-anchor:none]">
            {!ready ? (
              <div className="rounded-3xl bg-card p-6 text-sm text-muted-foreground">Loading access…</div>
            ) : sections.length === 0 ? (
              <NoMatches query={query} onClear={() => setQuery("")} />
            ) : (
              sections.map(({ module, rows }) => (
                <ModuleMatrix
                  key={`${scope}:${module.id}`}
                  module={module}
                  rows={rows}
                  draft={draft}
                  readOnly={isSelectedStaff}
                  isLocked={inCompany ? undefined : isLocked}
                  onApply={apply}
                  onUnlock={inCompany || isSelectedStaff ? undefined : unlockForCompany}
                />
              ))
            )}
          </div>

          {inCompany ? <TeamCapCard key={`${panel.override}`} tenantId={tenantId} panel={panel} onDone={() => void getCompanyPlanPanel(tenantId).then(setPanel)} /> : null}
          {inCompany ? (
            "ok" in adminAccess ? (
              <p className="text-pretty text-sm text-destructive">{adminAccess.message}</p>
            ) : (
              <CompanyAdminAccessPanel tenantId={tenantId} initial={adminAccess} />
            )
          ) : null}
        </div>
      </div>

      {dirty ? <MobileSaveBar {...saveProps} /> : null}

      <ReviewSheet
        open={reviewOpen && dirty}
        onOpenChange={setReviewOpen}
        changeLabel={changeLabel}
        saving={saving}
        onSave={saveAll}
        onUndo={restore}
        groups={reviewGroups}
      />

      <ChangePlanDialog
        key={panel.plan?.id ?? "none"}
        tenantId={tenantId}
        panel={panel}
        open={planOpen}
        onOpenChange={setPlanOpen}
        onDone={() => void Promise.all([reloadPlan(), reloadMembers()])}
      />

      <InviteAdminDialog
        tenantId={tenantId}
        companyName={companyName}
        open={inviteOpen}
        onOpenChange={setInviteOpen}
        onInvited={() => {
          setStatus("pending");
          void Promise.all([reloadInvites(), getCompanyPlanPanel(tenantId).then(setPanel)]);
        }}
      />

      <ResetPasswordDialog tenantId={tenantId} target={resetTarget} onClose={() => setResetTarget(null)} />

      <ConfirmDialog
        open={Boolean(activeConfirm)}
        onOpenChange={(open) => {
          if (!open) setActiveConfirm(null);
        }}
        title={activeConfirm?.next ? `Reactivate ${activeConfirm.user.email}?` : `Suspend ${activeConfirm?.user.email ?? "admin"}?`}
        description={
          activeConfirm?.next
            ? "This admin will be able to sign in again."
            : "This admin will not be able to sign in. Company data is kept."
        }
        confirmLabel={activeConfirm?.next ? "Reactivate" : "Suspend"}
        confirmVariant={activeConfirm?.next ? "default" : "destructive"}
        pending={busy}
        onConfirm={confirmToggleActive}
      />

      <ConfirmDialog
        open={Boolean(revokeTarget)}
        onOpenChange={(open) => {
          if (!open) setRevokeTarget(null);
        }}
        title={revokeTarget ? `Revoke invitation for ${revokeTarget.email}?` : "Revoke invitation?"}
        confirmLabel="Revoke"
        confirmVariant="destructive"
        pending={busy}
        onConfirm={confirmRevoke}
      />
    </div>
  );
}
