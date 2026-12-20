"use client";

import { Kpi, KpiRow } from "@/components/ui/kpi";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  CompanyOnboardCard,
  OnboardFieldError,
  OnboardPasswordField,
  onboardErrorId,
} from "@/components/users/company-onboard-card";
import { AppHeaderTitleSlot } from "@/components/app-header-slot";
import {
  DEFAULT_AVATAR_SEEDS,
  randomAvatarSeeds,
  type AvatarChoice,
} from "@/lib/avatar-choice";
import { useLoadingRouter as useRouter } from "@/components/loading/loading-provider";
import { toast } from "sonner";
import {
  createCompanyTeamMemberForTenant,
  listCompanyUsersForTenant,
  resetCompanyUserPasswordForTenant,
  setCompanyUserActiveForTenant,
  setCompanyUserRoleForTenant,
  setCompanyUserTagsForTenant,
  type CompanyUserRow,
} from "@/actions/company-users";
import {
  getStaffPermissionsForCompany,
  updateStaffPermissions,
} from "@/actions/org-permissions";
import {
  inviteCompanyUser,
  listTenantUserInvitations,
  resendCompanyUserInvitation,
  revokeCompanyUserInvitation,
} from "@/actions/invitations";
import {
  inviteCompanyUserForSuperadmin,
  listCompanyInvitationsForSuperadmin,
  listCompanyUsers,
  resendCompanyInvitationForSuperadmin,
  revokeCompanyInvitationForSuperadmin,
  resetCompanyUserPasswordForSuperadmin,
  setCompanyUserActiveForSuperadmin,
  setCompanyUserRoleForSuperadmin,
  setCompanyUserTagsForSuperadmin,
  deleteCompanyUserForSuperadmin,
} from "@/actions/superadmin-company-access";
import { formatEmptyCell } from "@/components/platform/format-empty-cell";
import { DicebearAvatar } from "@/components/dicebear-avatar";
import { DEFAULT_AVATAR_STYLE } from "@/lib/avatar-styles";
import { PlatformListFooter } from "@/components/platform/platform-list-footer";
import {
  PLATFORM_PAGE_SIZE_OPTIONS,
  PLATFORM_TOOLBAR_CONTROL,
  PlatformListToolbar,
} from "@/components/platform/platform-list-toolbar";
import { PlatformSearchField } from "@/components/platform/platform-search-field";
import {
  PLATFORM_TABLE_CELL,
  PLATFORM_TABLE_HEAD,
  PLATFORM_TABLE_ROW,
  PlatformMobileCardList,
  PlatformStatusLabel,
  PlatformTableEmptyRow,
  PlatformTableShell,
} from "@/components/platform/platform-table";
import {
  CompanyInvitationsTableSkeleton,
  CompanyUsersTableSkeleton,
} from "@/components/superadmin/company-detail-tab-skeleton";
import { CompanyUsersTableBodySkeleton } from "@/components/users/company-users-skeleton";
import { PasswordInput } from "@/components/password-input";
import { PasswordRequirements } from "@/components/password/password-requirements";
import { PasswordStrengthMeter } from "@/components/password/password-strength-meter";
import { CopyInvitationLinkButton } from "@/components/superadmin/company-users/copy-invitation-link";
import { Checkbox } from "@/components/ui/checkbox";
import { isPasswordPolicyMet } from "@/lib/password-policy";
import {
  ONBOARD_SEAT_FULL_MESSAGE,
  firstInvalidOnboardField,
  hasOnboardErrors,
  validateOnboardDraft,
  visibleOnboardErrors,
  type OnboardField,
  type OnboardServerField,
} from "@/lib/onboard-teammate-validation";
import {
  isStaffModuleGroupEnabled,
  USER_ROW_MODULE_GROUPS,
  userRowModuleGroupAvailable,
} from "@/lib/permissions/staff-module-presets";
import { UserModulesMenu } from "@/components/users/user-modules-menu";
import { UserTagBadges, UserTagsFields } from "@/components/users/user-tags";
import type { UserTags } from "@/lib/user-tags";
import { useI18n } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MoreHorizontal, RotateCw, Trash2, Users } from "lucide-react";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { UserInvitationView } from "@/lib/user-invitations";
import { cn } from "@/lib/utils";
import { formatPhoneInputAsYouType } from "@/lib/phone";
import { normalizeOrgPermissionPatch } from "@/lib/permissions/org-update-rules";
import { patchForStaffModuleGroup } from "@/lib/permissions/staff-module-presets";

export type UsersWorkspaceCapabilities = {
  invite: boolean;
  updateUser: boolean;
  resetPassword: boolean;
  manageStaffPermissions: boolean;
  /** Superadmin only: permanently delete a company admin or staff login. */
  deleteUser?: boolean;
  /** Superadmin view: company admins only. Invites are admin invites and role changes are off. */
  adminsOnly?: boolean;
  /** Company view: admin rows are read-only here, because the superadmin manages company admins. */
  lockAdminRows?: boolean;
};

type UserRow = CompanyUserRow;

const ROLE_OPTIONS = [
  { value: "admin", label: "Company admin" },
  { value: "staff", label: "Staff" },
];

type RoleFilter = "all" | "admin" | "staff";

const ROLE_FILTER_OPTIONS = [{ value: "all", label: "All roles" }, ...ROLE_OPTIONS];

const PRESSABLE = "active:scale-[0.96] transition-transform";
/** Modules a new teammate starts with on the onboard card (Dashboard, Sales, Purchases). */
const ONBOARD_DEFAULT_MODULES = ["main", "sales", "purchases"];
const ROLE_SELECT = cn(PLATFORM_TOOLBAR_CONTROL, "w-full px-3");
const AVATAR_OUTLINE =
  "outline outline-1 outline-black/10 dark:outline-white/10";

function formatExpiry(value: string) {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) return formatEmptyCell(trimmed);
  return trimmed.slice(0, 16).replace("T", " ");
}

function invitationLinkSubline(expiresAt: string) {
  return `Single-use · Copy now — link isn’t stored · Expires ${formatExpiry(expiresAt)}`;
}

function invitationStatus(row: UserInvitationView): {
  label: string;
  variant: "success" | "warning" | "danger" | "muted";
} {
  if (row.expired) return { label: "Expired", variant: "muted" };
  if (row.status === "pending") return { label: "Pending", variant: "warning" };
  if (row.status === "accepted") return { label: "Accepted", variant: "success" };
  if (row.status === "revoked") return { label: "Revoked", variant: "danger" };
  return { label: formatEmptyCell(row.status), variant: "muted" };
}

function pageForRow(rows: { id: string }[], id: string, pageSize: number) {
  const index = rows.findIndex((row) => row.id === id);
  if (index < 0) return 1;
  return Math.floor(index / pageSize) + 1;
}

function clampPage(page: number, total: number, pageSize: number) {
  if (total <= 0) return 1;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  return Math.min(Math.max(1, page), totalPages);
}

/** Team seat usage for the company, from the plan's team member cap. `limit` null = unlimited. */
export type TeamSeatView = {
  used: number;
  limit: number | null;
  activeMembers: number;
  pendingInvites: number;
};

type Props = {
  tenantId: string;
  mode: "platform" | "company";
  initialUsers: UserRow[];
  initialOrgPolicies: Record<string, boolean>;
  /** Staff module assignments for every staff row, loaded on the server. */
  initialStaffByUser?: Record<string, Record<string, boolean>>;
  /** Shows the Active / Suspended / Pending invite filters above the list. */
  showStatusFilters?: boolean;
  capabilities: UsersWorkspaceCapabilities;
  seatSummary?: TeamSeatView | null;
  /** Signed-in user; the company team list leaves this person out. */
  currentUserId?: string | null;
};

export function CompanyUsersWorkspace(props: Props) {
  return (
    <Suspense fallback={<CompanyUsersWorkspaceFallback />}>
      <CompanyUsersWorkspaceInner {...props} />
    </Suspense>
  );
}

function CompanyUsersWorkspaceFallback() {
  return (
    <div className="flex flex-col gap-6">
      <CompanyUsersTableSkeleton />
      <CompanyInvitationsTableSkeleton />
    </div>
  );
}

function CompanyUsersWorkspaceInner({
  tenantId,
  mode,
  initialUsers,
  initialOrgPolicies,
  initialStaffByUser = {},
  showStatusFilters = false,
  capabilities,
  seatSummary = null,
  currentUserId = null,
}: Props) {
  const router = useRouter();
  const { t } = useI18n();
  const [onboardTags, setOnboardTags] = useState<UserTags>({ department: "", roleTags: [] });
  const [tagTarget, setTagTarget] = useState<CompanyUserRow | null>(null);
  const [tagDraft, setTagDraft] = useState<UserTags>({ department: "", roleTags: [] });
  const [users, setUsers] = useState(initialUsers);
  const [invitations, setInvitations] = useState<UserInvitationView[]>([]);
  const orgPolicies = initialOrgPolicies;
  const [usersLoadedFor, setUsersLoadedFor] = useState<string | null>(tenantId);
  const [invitesLoadedFor, setInvitesLoadedFor] = useState<string | null>(null);
  const [listTenantId, setListTenantId] = useState(tenantId);
  const [inviteRole, setInviteRole] = useState<"admin" | "staff">(
    capabilities.adminsOnly ? "admin" : "staff",
  );
  const [invitePhone, setInvitePhone] = useState("");
  const [copyLinks, setCopyLinks] = useState<Record<string, string>>({});
  const [query, setQuery] = useState("");
  const [pageSize, setPageSize] = useState("25");
  const [usersPage, setUsersPage] = useState(1);
  const [invitesPage, setInvitesPage] = useState(1);
  const [pending, start] = useTransition();
  const [staffByUser, setStaffByUser] = useState<Record<string, Record<string, boolean>>>(() => ({
    ...initialStaffByUser,
  }));
  const [statusFilter, setStatusFilter] = useState<"active" | "suspended" | "pending">("active");
  /** Company team list only: All / Active / Suspended segmented filter. */
  const [companyStatusView, setCompanyStatusView] = useState<"all" | "active" | "suspended">("all");
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("all");
  const [passwordTarget, setPasswordTarget] = useState<UserRow | null>(null);
  const [passwordValue, setPasswordValue] = useState("");
  const [activeConfirm, setActiveConfirm] = useState<{ user: UserRow; next: boolean } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<UserRow | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<UserInvitationView | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteMode, setInviteMode] = useState<"create" | "invite">("create");
  const [onboardEmail, setOnboardEmail] = useState("");
  const [createName, setCreateName] = useState("");
  const [createPassword, setCreatePassword] = useState("");
  const [createConfirm, setCreateConfirm] = useState("");
  /** Create now only: the teammate must change the temporary password at first sign-in unless unticked. */
  const [createRequirePasswordChange, setCreateRequirePasswordChange] = useState(true);
  const [inviteModules, setInviteModules] = useState<string[]>(ONBOARD_DEFAULT_MODULES);
  /** Fields the user has left; their errors show once they have been touched. */
  const [onboardTouched, setOnboardTouched] = useState<Partial<Record<OnboardField, boolean>>>({});
  /** True after a submit attempt, so every field reports its error at once. */
  const [onboardSubmitted, setOnboardSubmitted] = useState(false);
  /** A server rejection. With a `field` it sits under that input; without one it shows as a form alert. */
  const [onboardServerError, setOnboardServerError] = useState<{
    message: string;
    field?: OnboardServerField;
  } | null>(null);
  const onboardFormRef = useRef<HTMLFormElement>(null);
  const [avatarSeeds, setAvatarSeeds] = useState<string[]>(DEFAULT_AVATAR_SEEDS);
  const [onboardAvatar, setOnboardAvatar] = useState<AvatarChoice>({
    mode: "generate",
    seed: DEFAULT_AVATAR_SEEDS[0],
  });
  const seatFull =
    seatSummary !== null && seatSummary.limit !== null && seatSummary.used >= seatSummary.limit;
  const visibleModuleGroups = USER_ROW_MODULE_GROUPS.filter((group) =>
    userRowModuleGroupAvailable(group.id, initialOrgPolicies),
  );
  const isCreateNow = mode === "company" && inviteMode === "create";
  /** Staff teammates need at least one module when the module picker is on screen. */
  const requiresModules =
    mode === "company" &&
    visibleModuleGroups.length > 0 &&
    (isCreateNow || inviteRole === "staff");
  const existingEmails = useMemo(
    () => new Set(users.map((user) => user.email.trim().toLowerCase())),
    [users],
  );
  const pendingInviteEmails = useMemo(
    () =>
      new Set(
        invitations
          .filter((row) => row.status === "pending" && !row.expired)
          .map((row) => row.email.trim().toLowerCase()),
      ),
    [invitations],
  );
  const onboardDraftErrors = validateOnboardDraft({
    mode: isCreateNow ? "create" : "invite",
    email: onboardEmail,
    name: createName,
    password: createPassword,
    confirm: createConfirm,
    phone: invitePhone,
    moduleIds: inviteModules,
    requiresModules,
    existingEmails,
    pendingInviteEmails,
  });
  const onboardErrors = visibleOnboardErrors(onboardDraftErrors, onboardTouched, onboardSubmitted);
  if (onboardServerError?.field) {
    onboardErrors[onboardServerError.field] = onboardServerError.message;
  }
  const onboardFormError =
    onboardServerError && !onboardServerError.field ? onboardServerError.message : null;
  const [invitationsOpen, setInvitationsOpen] = useState(false);
  const [invitationQuery, setInvitationQuery] = useState("");

  const usersLoading = usersLoadedFor !== tenantId;
  const invitesLoading = capabilities.invite && invitesLoadedFor !== tenantId;
  const size = Number(pageSize) || 25;

  if (listTenantId !== tenantId) {
    setListTenantId(tenantId);
    setUsers(initialUsers);
    setInvitations([]);
    setCopyLinks({});
    setQuery("");
    setUsersPage(1);
    setInvitesPage(1);
    setUsersLoadedFor(tenantId);
    setStaffByUser({ ...initialStaffByUser });
  }

  const reloadUsers = useCallback(() => {
    const task =
      mode === "platform"
        ? listCompanyUsers(tenantId)
        : listCompanyUsersForTenant();
    return task.then(setUsers).catch(() => toast.error("Could not load users."));
  }, [mode, tenantId]);

  const reloadInvitations = useCallback(() => {
    const task =
      mode === "platform"
        ? listCompanyInvitationsForSuperadmin(tenantId)
        : listTenantUserInvitations(tenantId);
    return task
      .then((rows) => {
        setInvitations(rows);
        return rows;
      })
      .catch(() => {
        toast.error("Could not load invitations.");
        return [] as UserInvitationView[];
      });
  }, [mode, tenantId]);

  useEffect(() => {
    if (!capabilities.invite) return;
    let active = true;
    const task =
      mode === "platform"
        ? listCompanyInvitationsForSuperadmin(tenantId)
        : listTenantUserInvitations(tenantId);
    task
      .then((rows) => {
        if (active) setInvitations(rows);
      })
      .catch(() => {
        if (active) toast.error("Could not load invitations.");
      })
      .finally(() => {
        if (active) setInvitesLoadedFor(tenantId);
      });
    return () => {
      active = false;
    };
  }, [capabilities.invite, mode, tenantId]);

  /** Company team list: everyone except the signed-in user. Platform keeps the full list. */
  const listUsers = useMemo(
    () => (mode === "company" && currentUserId ? users.filter((user) => user.id !== currentUserId) : users),
    [users, mode, currentUserId],
  );
  const activeCount = listUsers.filter((user) => user.active).length;
  const suspendedCount = listUsers.length - activeCount;
  const showingInvitations = mode === "platform" && statusFilter === "pending";

  const filteredUsers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return listUsers.filter((user) => {
      if (showStatusFilters && statusFilter !== "pending" && user.active !== (statusFilter === "active")) {
        return false;
      }
      if (mode === "company" && companyStatusView !== "all" && user.active !== (companyStatusView === "active")) {
        return false;
      }
      if (roleFilter !== "all" && user.role !== roleFilter) return false;
      if (!q) return true;
      return user.name.toLowerCase().includes(q) || user.email.toLowerCase().includes(q);
    });
  }, [listUsers, query, showStatusFilters, statusFilter, roleFilter, mode, companyStatusView]);

  const filteredInvitations = useMemo(() => {
    const q = invitationQuery.trim().toLowerCase();
    if (!q) return invitations;
    return invitations.filter((row) => row.email.toLowerCase().includes(q));
  }, [invitations, invitationQuery]);

  const safeUsersPage = clampPage(usersPage, filteredUsers.length, size);
  const safeInvitesPage = clampPage(invitesPage, filteredInvitations.length, size);
  const pagedUsers = useMemo(
    () => filteredUsers.slice((safeUsersPage - 1) * size, safeUsersPage * size),
    [filteredUsers, safeUsersPage, size],
  );
  const pagedInvitations = filteredInvitations.slice(
    (safeInvitesPage - 1) * size,
    safeInvitesPage * size,
  );

  useEffect(() => {
    if (!capabilities.manageStaffPermissions) return;
    const toLoad = pagedUsers
      .filter((u) => u.role === "staff" && !staffByUser[u.id])
      .map((u) => u.id);
    if (!toLoad.length) return;

    let active = true;
    void Promise.all(
      toLoad.map((id) =>
        getStaffPermissionsForCompany(tenantId, id).then((result) =>
          result.ok && result.assignments ? ([id, result.assignments] as const) : null,
        ),
      ),
    ).then((rows) => {
      if (!active) return;
      const next: Record<string, Record<string, boolean>> = {};
      for (const row of rows) {
        if (row) next[row[0]] = row[1];
      }
      if (Object.keys(next).length) {
        setStaffByUser((prev) => ({ ...prev, ...next }));
      }
    });

    return () => {
      active = false;
    };
  }, [capabilities.manageStaffPermissions, pagedUsers, staffByUser, tenantId]);

  if (listTenantId === tenantId) {
    if (usersPage !== safeUsersPage) setUsersPage(safeUsersPage);
    if (invitesPage !== safeInvitesPage) setInvitesPage(safeInvitesPage);
  }

  function onQueryChange(value: string) {
    setQuery(value);
    setUsersPage(1);
  }

  function onInvitationQueryChange(value: string) {
    setInvitationQuery(value);
    setInvitesPage(1);
  }

  function onPageSizeChange(value: string) {
    setPageSize(value);
    setUsersPage(1);
    setInvitesPage(1);
  }

  function revealInvitation(rows: UserInvitationView[], invitationId: string, email: string) {
    if (!rows.some((row) => row.id === invitationId)) return;
    const q = invitationQuery.trim().toLowerCase();
    const hidden = Boolean(q) && !email.toLowerCase().includes(q);
    if (hidden) {
      setInvitationQuery("");
    }
    const visible = hidden ? rows : rows.filter((row) => !q || row.email.toLowerCase().includes(q));
    setInvitesPage(pageForRow(visible, invitationId, size));
  }

  function onToggleUserModuleGroup(user: UserRow, groupId: string, enabled: boolean) {
    if (user.role !== "staff") return;
    const patch = patchForStaffModuleGroup(groupId, enabled, orgPolicies);
    if (!Object.keys(patch).length) return;

    const current = staffByUser[user.id] ?? {};
    const snapshot = current;
    setStaffByUser((prev) => ({
      ...prev,
      [user.id]: normalizeOrgPermissionPatch(current, patch),
    }));

    start(async () => {
      const result = await updateStaffPermissions(user.id, patch);
      if (!result.ok) {
        toast.error(result.message);
        setStaffByUser((prev) => ({ ...prev, [user.id]: snapshot }));
      }
    });
  }

  function staffAssignmentsForRow(user: UserRow): Record<string, boolean> | null {
    if (user.role === "admin") return {};
    if (user.role !== "staff") return {};
    return staffByUser[user.id] ?? null;
  }

  /** Any edit to a field clears a server rejection so stale messages never linger. */
  function clearingServerError<T>(setter: (value: T) => void) {
    return (value: T) => {
      setOnboardServerError(null);
      setter(value);
    };
  }

  function touchOnboardField(field: OnboardField) {
    setOnboardTouched((prev) => ({ ...prev, [field]: true }));
  }

  /** Switching Create now / Send invite starts with a clean slate, so the other mode's errors don't flash. */
  function changeOnboardMode(next: "create" | "invite") {
    setOnboardTouched({});
    setOnboardSubmitted(false);
    setOnboardServerError(null);
    setInviteMode(next);
  }

  function toggleOnboardModule(id: string, next: boolean) {
    setOnboardServerError(null);
    touchOnboardField("modules");
    setInviteModules((prev) =>
      next ? [...new Set([...prev, id])] : prev.filter((moduleId) => moduleId !== id),
    );
  }

  /** Moves focus to the first field that needs attention. Works for both the card and the dialog form. */
  function focusOnboardField(form: HTMLFormElement, field: OnboardField | undefined) {
    if (!field) return;
    const wrapper = form.querySelector<HTMLElement>(`[data-onboard-field="${field}"]`);
    wrapper?.querySelector<HTMLElement>("input, button")?.focus();
  }

  function reportOnboardFailure(
    form: HTMLFormElement,
    failure: { message: string; field?: OnboardServerField },
  ) {
    setOnboardServerError({ message: failure.message, field: failure.field });
    focusOnboardField(form, failure.field);
  }

  /** Clears the whole onboard draft, including validation state. The inline card's mode is left alone. */
  function resetOnboardDraft() {
    setOnboardTags({ department: "", roleTags: [] });
    setOnboardEmail("");
    setCreateName("");
    setCreatePassword("");
    setCreateConfirm("");
    setCreateRequirePasswordChange(true);
    setInvitePhone("");
    setInviteModules(ONBOARD_DEFAULT_MODULES);
    setOnboardAvatar({ mode: "generate", seed: avatarSeeds[0] });
    setOnboardTouched({});
    setOnboardSubmitted(false);
    setOnboardServerError(null);
  }

  function onInvite(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setOnboardSubmitted(true);
    setOnboardServerError(null);

    // The submit button is disabled when the seat allowance is full, so this only guards a stray submit.
    if (seatFull) return;

    if (hasOnboardErrors(onboardDraftErrors)) {
      focusOnboardField(form, firstInvalidOnboardField(onboardDraftErrors));
      return;
    }

    const email = onboardEmail.trim().toLowerCase();

    if (isCreateNow) {
      const name = createName.trim();
      start(async () => {
        const result = await createCompanyTeamMemberForTenant({
          ...onboardTags,
          name,
          email,
          password: createPassword,
          moduleIds: inviteModules,
          avatar: onboardAvatar,
          requirePasswordChange: createRequirePasswordChange,
        });
        if (!result.ok) {
          reportOnboardFailure(form, result);
          return;
        }
        toast.success("Teammate created. Share the temporary password with them.");
        resetOnboardDraft();
        setInviteOpen(false);
        await reloadUsers();
        router.refresh();
      });
      return;
    }

    const phone = invitePhone.trim();
    start(async () => {
      const result =
        mode === "platform"
          ? await inviteCompanyUserForSuperadmin({ ...onboardTags, tenantId, email, role: inviteRole, phone: phone || undefined })
          : await inviteCompanyUser({
              ...onboardTags,
              tenantId,
              email,
              role: inviteRole,
              phone: phone || null,
              moduleIds: inviteRole === "staff" ? inviteModules : undefined,
            });
      if (!result.ok) {
        reportOnboardFailure(form, result);
        return;
      }
      toast.success("Invitation created");
      if (!result.emailSent && result.emailWarning) {
        toast.message(result.emailWarning);
      }
      if (result.whatsappWarning) {
        toast.message(result.whatsappWarning);
      }
      setCopyLinks((prev) => ({ ...prev, [result.invitationId]: result.acceptUrl }));
      resetOnboardDraft();
      setInviteOpen(false);
      const rows = await reloadInvitations();
      revealInvitation(rows, result.invitationId, email);
      if (mode === "platform") {
        setStatusFilter("pending");
      } else {
        setInvitationsOpen(true);
      }
    });
  }

  function resetOnboard() {
    resetOnboardDraft();
    setInviteMode("create");
  }

  function shuffleOnboardAvatars() {
    const seeds = randomAvatarSeeds();
    setAvatarSeeds(seeds);
    setOnboardAvatar({ mode: "generate", seed: seeds[0] });
  }

  function submitPasswordReset() {
    if (!passwordTarget) return;
    const password = passwordValue.trim();
    if (!isPasswordPolicyMet(password)) {
      toast.error("Password must be at least 8 characters and include a letter and a number.");
      return;
    }
    start(async () => {
      const result =
        mode === "platform"
          ? await resetCompanyUserPasswordForSuperadmin(tenantId, passwordTarget.id, password)
          : await resetCompanyUserPasswordForTenant(passwordTarget.id, password);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success("Password reset");
      setPasswordTarget(null);
      setPasswordValue("");
    });
  }

  function onChangeRole(user: UserRow, role: string) {
    start(async () => {
      const result =
        mode === "platform"
          ? await setCompanyUserRoleForSuperadmin(tenantId, user.id, role)
          : await setCompanyUserRoleForTenant(user.id, role);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success("Role updated");
      await reloadUsers();
    });
  }

  function confirmToggleActive() {
    if (!activeConfirm) return;
    const { user, next } = activeConfirm;
    start(async () => {
      const result =
        mode === "platform"
          ? await setCompanyUserActiveForSuperadmin(tenantId, user.id, next)
          : await setCompanyUserActiveForTenant(user.id, next);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success(next ? "Account reactivated" : "Account deactivated");
      setActiveConfirm(null);
      await reloadUsers();
    });
  }

  function confirmDeleteUser() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    start(async () => {
      const result = await deleteCompanyUserForSuperadmin(tenantId, target.id);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success("Account deleted");
      setDeleteTarget(null);
      await reloadUsers();
    });
  }

  function confirmRevokeInvitation() {
    if (!revokeTarget) return;
    const row = revokeTarget;
    start(async () => {
      const result =
        mode === "platform"
          ? await revokeCompanyInvitationForSuperadmin(tenantId, row.id)
          : await revokeCompanyUserInvitation(tenantId, row.id);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success("Invitation revoked");
      setRevokeTarget(null);
      setCopyLinks((prev) => {
        const next = { ...prev };
        delete next[row.id];
        return next;
      });
      await reloadInvitations();
    });
  }

  function onResend(row: UserInvitationView) {
    start(async () => {
      const result =
        mode === "platform"
          ? await resendCompanyInvitationForSuperadmin(tenantId, row.id)
          : await resendCompanyUserInvitation(tenantId, row.id);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success("Invitation resent");
      if (!result.emailSent && result.emailWarning) {
        toast.message(result.emailWarning);
      }
      if (result.whatsappWarning) {
        toast.message(result.whatsappWarning);
      }
      setCopyLinks((prev) => ({ ...prev, [result.invitationId]: result.acceptUrl }));
      const rows = await reloadInvitations();
      revealInvitation(rows, result.invitationId, row.email);
    });
  }

  const loading = usersLoading || invitesLoading;
  const usersEmpty = listUsers.length === 0 ? "No users yet." : "No users match your search.";
  const invitationsEmpty =
    invitations.length === 0 ? "No invitations yet." : "No invitations match your search.";

  const usersTrulyEmpty = !usersLoading && listUsers.length === 0;
  const invitesTrulyEmpty = !invitesLoading && invitations.length === 0;

  /** Rights for one row. On the company side, admin rows are read-only (the superadmin owns them). */
  function rowCapabilities(user: UserRow): UsersWorkspaceCapabilities {
    if (capabilities.lockAdminRows && user.role === "admin") {
      return {
        ...capabilities,
        invite: false,
        updateUser: false,
        resetPassword: false,
        manageStaffPermissions: false,
      };
    }
    return capabilities;
  }

  /** Role select is for staff rows on the company side. The superadmin view never changes roles. */
  function canChangeRole(user: UserRow): boolean {
    if (capabilities.adminsOnly) return false;
    return rowCapabilities(user).updateUser;
  }

  /**
   * Company team row actions: one Edit button (opens module access for staff) and a
   * more-actions menu for password reset and activate/deactivate.
   */
  function renderUserActions(user: CompanyUserRow, layout: "stack" | "inline" = "inline") {
    const caps = rowCapabilities(user);
    const canDelete = Boolean(caps.deleteUser) && user.role !== "superadmin";
    const hasMenu = caps.resetPassword || caps.updateUser || canDelete;
    const showAccess = mode === "company";
    if (!hasMenu && !showAccess) return null;
    return (
      <div
        className={cn(
          "flex items-center gap-2",
          layout === "stack" ? "w-full" : "justify-end"
        )}
      >
        {showAccess ? (
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => router.push(`/settings/access?user=${encodeURIComponent(user.id)}`)}
            className="min-h-10 rounded-xl border-[var(--color-border-subtle)] px-3"
            aria-label={`Access control for ${user.email}`}
          >
            Access
          </Button>
        ) : null}
        {hasMenu ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  disabled={pending}
                  className="min-h-10 min-w-10 rounded-xl border-[var(--color-border-subtle)]"
                  aria-label={`More actions for ${user.email}`}
                />
              }
            >
              <MoreHorizontal className="size-4" aria-hidden />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" side="bottom" className="w-56 max-w-[calc(100vw-2rem)]">
              {caps.updateUser ? <DropdownMenuItem onClick={() => {
                setTagDraft({ department: user.department ?? "", roleTags: user.roleTags ?? [] });
                setTagTarget(user);
              }}>{t("teamAccess.editTags")}</DropdownMenuItem> : null}
              {caps.resetPassword ? (
                <DropdownMenuItem
                  onClick={() => {
                    setPasswordValue("");
                    setPasswordTarget(user);
                  }}
                >
                  Reset password
                </DropdownMenuItem>
              ) : null}
              {caps.updateUser ? (
                <DropdownMenuItem
                  variant={user.active ? "destructive" : "default"}
                  onClick={() => setActiveConfirm({ user, next: !user.active })}
                >
                  {user.active ? "Deactivate" : "Reactivate"}
                </DropdownMenuItem>
              ) : null}
              {canDelete ? (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onClick={() => setDeleteTarget(user)}>
                    Delete account
                  </DropdownMenuItem>
                </>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>
    );
  }

  /** Teammate avatar stack, rendered beside the page title in the app header. */
  function renderCompanyAvatars() {
    const shown = listUsers.slice(0, 3);
    const overflow = listUsers.length - shown.length;
    if (shown.length === 0) return null;
    return (
      <div className="flex items-center" aria-label={`${listUsers.length} teammates`}>
        {shown.map((user, index) => (
          <DicebearAvatar
            key={user.id}
            userId={user.id}
            avatarStyle={user.avatarStyle}
            size={32}
            alt=""
            fallbackInitial={user.name || user.email}
            choice={user.avatar}
            className={cn(
              "size-8 rounded-full bg-card ring-2 ring-background",
              AVATAR_OUTLINE,
              index > 0 && "-ml-2",
            )}
          />
        ))}
        {overflow > 0 ? (
          <span className="-ml-2 flex size-8 items-center justify-center rounded-full bg-muted text-xs font-medium text-muted-foreground ring-2 ring-background">
            +{overflow}
          </span>
        ) : null}
      </div>
    );
  }

  /** Company team stats strip: seats, active, suspended, and pending invites. */
  function renderCompanyStats(summary: TeamSeatView) {
    return (
      <div className="flex flex-col gap-3">
        <KpiRow at="md">
          <Kpi
            tone="hero"
            icon={Users}
            label="Seats"
            value={`${summary.used}`}
            caption={summary.limit === null ? "No limit" : `of ${summary.limit} used`}
            visual={summary.limit ? { kind: "progress", value: summary.used / summary.limit } : undefined}
          />
          <Kpi tone="info" label="Active" value={String(activeCount)} caption="Can sign in" />
          <Kpi tone="risk" litWhen={suspendedCount} label="Suspended" value={String(suspendedCount)} caption="Sign-in off" />
          <Kpi tone="warn" litWhen={summary.pendingInvites} label="Pending invites" value={String(summary.pendingInvites)} caption="Awaiting acceptance" />
        </KpiRow>
        {seatFull ? (
          <p className="text-pretty text-sm text-muted-foreground">
            Your team allowance is full. Remove or deactivate a teammate, or ask Amekit Sales and Collect to raise the limit.
          </p>
        ) : null}
      </div>
    );
  }

  /** All / Active / Suspended filter for the company team list. */
  const companyStatusSegment = (
    <div
      role="tablist"
      aria-label="Filter by status"
      className="inline-flex shrink-0 gap-1 rounded-[14px] border border-[var(--color-border-subtle)] bg-card p-1"
    >
      {(
        [
          { id: "all", label: "All", count: listUsers.length },
          { id: "active", label: "Active", count: activeCount },
          { id: "suspended", label: "Suspended", count: suspendedCount },
        ] as const
      ).map((option) => (
        <button
          key={option.id}
          type="button"
          role="tab"
          aria-selected={companyStatusView === option.id}
          onClick={() => setCompanyStatusView(option.id)}
          className={cn(
            "h-9 rounded-[10px] px-3.5 text-sm font-medium transition-colors",
            companyStatusView === option.id
              ? "bg-foreground text-background"
              : "text-muted-foreground hover:bg-muted hover:text-foreground"
          )}
        >
          {option.label} <span className="tabular-nums opacity-70">{option.count}</span>
        </button>
      ))}
    </div>
  );

  /* Platform (superadmin) layout helpers. Company mode keeps its own table and toolbar. */

  function renderPlatformIdentity(user: UserRow, avatarSize: number) {
    return (
      <div className="flex min-w-0 items-center gap-3">
        <DicebearAvatar
          userId={user.id}
          avatarStyle={user.avatarStyle}
          size={avatarSize}
          alt=""
          fallbackInitial={user.name || user.email}
                choice={user.avatar}
          className={AVATAR_OUTLINE}
        />
        <div className="min-w-0">
          <div className="truncate font-medium">{formatEmptyCell(user.name)}</div>
          <div className="truncate text-sm text-muted-foreground">{formatEmptyCell(user.email)}</div>
          <UserTagBadges department={user.department} roleTags={user.roleTags} />
        </div>
      </div>
    );
  }

  function renderPlatformRole(user: UserRow) {
    if (!canChangeRole(user)) {
      return <span className="text-sm capitalize text-muted-foreground">{user.role}</span>;
    }
    return (
      <ErpDropdown
        value={user.role === "staff" ? "staff" : "admin"}
        onChange={(role) => onChangeRole(user, role)}
        options={ROLE_OPTIONS}
        size="md"
        compact
        truncateLabel
        aria-label={`Role for ${user.email}`}
        disabled={pending}
        className={ROLE_SELECT}
      />
    );
  }

  function renderPlatformStatus(user: UserRow) {
    return (
      <PlatformStatusLabel
        label={user.active ? "Active" : "Inactive"}
        variant={user.active ? "success" : "muted"}
      />
    );
  }

  /** Modules as chips. Staff can open their row's permission panel; admins always hold every module. */
  function renderPlatformModules(user: UserRow) {
    if (user.role === "admin") {
      // Admins hold every module the company's plan enables. List only those names.
      const enabledNames = visibleModuleGroups.map((group) => group.label);
      return (
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label={`View enabled modules for ${user.name || user.email}`}
            className="inline-flex min-h-9 cursor-pointer items-center rounded-[var(--radius-field)] border border-[var(--color-border-subtle)] px-3 text-sm font-medium text-foreground transition-colors hover:bg-[var(--color-field)]"
          >
            View
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="min-w-[12rem]">
            {enabledNames.length === 0 ? (
              <DropdownMenuItem disabled className="px-3 py-2">
                No modules enabled
              </DropdownMenuItem>
            ) : (
              enabledNames.map((name) => (
                <DropdownMenuItem key={name} className="px-3 py-2">
                  {name}
                </DropdownMenuItem>
              ))
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      );
    }
    const assignments = staffAssignmentsForRow(user);
    if (assignments === null) {
      return <span className="text-sm text-muted-foreground">Loading…</span>;
    }
    const enabled = visibleModuleGroups
      .filter((group) => isStaffModuleGroupEnabled(group.id, assignments, orgPolicies))
      .map((group) => group.label);
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        {enabled.length === 0 ? (
          <span className="text-sm text-muted-foreground">No modules</span>
        ) : (
          enabled.map((label) => (
            <span
              key={label}
              className="rounded-full bg-[var(--color-field)] px-2.5 py-1 text-xs font-medium text-foreground"
            >
              {label}
            </span>
          ))
        )}
      </div>
    );
  }

  function renderPlatformRowMenu(user: UserRow) {
    const caps = rowCapabilities(user);
    const canDelete = Boolean(caps.deleteUser) && user.role !== "superadmin";
    if (!caps.resetPassword && !caps.updateUser && !canDelete) return null;
    return (
      <DropdownMenu>
        <DropdownMenuTrigger
          disabled={pending}
          aria-label={`More actions for ${user.name || user.email}`}
          className="inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-field)] text-muted-foreground transition-colors hover:bg-[var(--color-field)] hover:text-foreground disabled:pointer-events-none disabled:opacity-50"
        >
          <MoreHorizontal className="size-4" aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-[11rem]">
          {caps.resetPassword ? (
            <DropdownMenuItem
              className="cursor-pointer px-3 py-2"
              onClick={() => {
                setPasswordValue("");
                setPasswordTarget(user);
              }}
            >
              Reset password
            </DropdownMenuItem>
          ) : null}
          {caps.resetPassword && caps.updateUser ? <DropdownMenuSeparator /> : null}
          {caps.updateUser ? (
            <DropdownMenuItem
              variant={user.active ? "destructive" : "default"}
              className="cursor-pointer px-3 py-2"
              onClick={() => setActiveConfirm({ user, next: !user.active })}
            >
              {user.active ? "Deactivate" : "Reactivate"}
            </DropdownMenuItem>
          ) : null}
          {canDelete ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                className="cursor-pointer px-3 py-2"
                onClick={() => setDeleteTarget(user)}
              >
                Delete account
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }


  function renderPlatformToolbar() {
    const onInvitations = statusFilter === "pending";
    const statusOptions = [
      { id: "active" as const, label: "Active", count: String(activeCount) },
      { id: "suspended" as const, label: "Suspended", count: String(suspendedCount) },
      {
        id: "pending" as const,
        label: "Invitations",
        count: invitesLoading ? "…" : String(invitations.length),
      },
    ];
    return (
      <div className="flex flex-col gap-3 px-4 py-4 lg:flex-row lg:items-center lg:justify-between">
        <div
          role="group"
          aria-label="Filter by status"
          className="flex min-w-0 gap-1 overflow-x-auto rounded-[var(--radius-field)] bg-[var(--color-field)] p-1 lg:shrink-0"
        >
          {statusOptions.map((option) => {
            const selected = statusFilter === option.id;
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={selected}
                onClick={() => setStatusFilter(option.id)}
                className={cn(
                  "inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-[calc(var(--radius-field)-4px)] px-3.5 text-sm transition-colors",
                  selected
                    ? "bg-card font-semibold text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {option.label}
                <span className="tabular-nums text-muted-foreground">{option.count}</span>
              </button>
            );
          })}
        </div>
        <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center lg:justify-end">
          <PlatformSearchField
            value={onInvitations ? invitationQuery : query}
            onChange={(value) => (onInvitations ? onInvitationQueryChange(value) : onQueryChange(value))}
            placeholder={onInvitations ? "Search email" : "Search name or email"}
            aria-label={onInvitations ? "Search invitations" : "Search users"}
            className="w-full sm:w-64"
            inputClassName={PLATFORM_TOOLBAR_CONTROL}
          />
          <div className="flex flex-wrap items-center gap-2">
            {!onInvitations && !capabilities.adminsOnly ? (
              <ErpDropdown
                value={roleFilter}
                onChange={(value) => setRoleFilter(value as RoleFilter)}
                options={ROLE_FILTER_OPTIONS}
                aria-label="Filter by role"
                size="md"
                compact
                truncateLabel
                className={cn(PLATFORM_TOOLBAR_CONTROL, "w-full px-3 sm:w-44")}
              />
            ) : null}
            {capabilities.invite ? (
              <Button
                type="button"
                disabled={pending || seatFull}
                title={seatFull ? "Your team allowance is full" : undefined}
                onClick={() => setInviteOpen(true)}
                className={cn("min-h-10 flex-1 sm:flex-none", PRESSABLE)}
              >
                Invite user
              </Button>
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  function renderPlatformUsers() {
    if (usersLoading && users.length === 0) return <CompanyUsersTableSkeleton />;
    if (usersTrulyEmpty) {
      return <p className="text-pretty px-4 py-4 text-sm text-muted-foreground">No users yet.</p>;
    }
    return (
      <>
        <div className="hidden md:block">
          <PlatformTableShell embedded minWidth={760} aria-label="Company users">
            <thead>
              <tr>
                <th className={PLATFORM_TABLE_HEAD}>Name</th>
                <th className={PLATFORM_TABLE_HEAD}>Role</th>
                <th className={PLATFORM_TABLE_HEAD}>Modules</th>
                <th className={PLATFORM_TABLE_HEAD}>Status</th>
                <th className={cn(PLATFORM_TABLE_HEAD, "w-14")}>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredUsers.length === 0 ? (
                <PlatformTableEmptyRow colSpan={5}>{usersEmpty}</PlatformTableEmptyRow>
              ) : (
                pagedUsers.map((user) => {
                  return (
                    <tr key={user.id} className={PLATFORM_TABLE_ROW}>
                      <td className={PLATFORM_TABLE_CELL}>{renderPlatformIdentity(user, 36)}</td>
                      <td className={PLATFORM_TABLE_CELL}>
                        <div className="w-44 min-w-0">{renderPlatformRole(user)}</div>
                      </td>
                      <td className={PLATFORM_TABLE_CELL}>{renderPlatformModules(user)}</td>
                      <td className={PLATFORM_TABLE_CELL}>{renderPlatformStatus(user)}</td>
                      <td className={PLATFORM_TABLE_CELL}>{renderPlatformRowMenu(user)}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </PlatformTableShell>
        </div>

        <PlatformMobileCardList className="border-0 rounded-none">
          {filteredUsers.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground text-pretty">{usersEmpty}</p>
          ) : (
            pagedUsers.map((user) => {
              return (
                <article key={user.id} className="space-y-3 p-4">
                  <div className="flex items-center gap-2">
                    <div className="min-w-0 flex-1">{renderPlatformIdentity(user, 40)}</div>
                    {renderPlatformRowMenu(user)}
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">{renderPlatformRole(user)}</div>
                    {renderPlatformStatus(user)}
                  </div>
                  {renderPlatformModules(user)}
                </article>
              );
            })
          )}
        </PlatformMobileCardList>

        {!usersLoading && filteredUsers.length > 0 ? (
          <div className="flex items-center gap-3 border-t border-[var(--color-border-subtle)] px-4 py-3">
            <div className="min-w-0 flex-1">
              <PlatformListFooter
                page={safeUsersPage}
                pageSize={size}
                total={filteredUsers.length}
                onPage={setUsersPage}
              />
            </div>
            <div className="w-[7.5rem] shrink-0">
              <ErpDropdown
                value={pageSize}
                onChange={onPageSizeChange}
                options={PLATFORM_PAGE_SIZE_OPTIONS.map((option) => ({
                  value: option.value,
                  label: option.label,
                }))}
                aria-label="Rows per page"
                size="md"
                compact
                truncateLabel
                className={cn(PLATFORM_TOOLBAR_CONTROL, "w-full px-3")}
              />
            </div>
          </div>
        ) : null}
      </>
    );
  }

  function renderPlatformInvitations() {
    return (
      <>
        <div className="px-2 pb-2">{invitationsList}</div>
        {!invitesLoading && filteredInvitations.length > 0 ? (
          <div className="border-t border-[var(--color-border-subtle)] px-4 py-3">
            <PlatformListFooter
              page={safeInvitesPage}
              pageSize={size}
              total={filteredInvitations.length}
              onPage={setInvitesPage}
            />
          </div>
        ) : null}
      </>
    );
  }

  const invitationsList =
              invitesLoading && invitations.length === 0 ? (
                <CompanyInvitationsTableSkeleton />
              ) : invitesTrulyEmpty ? (
                <p className="text-pretty px-4 py-8 text-center text-sm text-muted-foreground">
                  No invitations yet.
                </p>
              ) : (
                <>
                  <div className="hidden md:block">
                    <PlatformTableShell embedded minWidth={720} aria-label="Invitations">
                      <thead>
                        <tr>
                          <th className={PLATFORM_TABLE_HEAD}>Email</th>
                          <th className={PLATFORM_TABLE_HEAD}>Role</th>
                          <th className={PLATFORM_TABLE_HEAD}>Status</th>
                          <th className={PLATFORM_TABLE_HEAD}>Expires</th>
                          <th className={PLATFORM_TABLE_HEAD}>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredInvitations.length === 0 ? (
                          <PlatformTableEmptyRow colSpan={5}>{invitationsEmpty}</PlatformTableEmptyRow>
                        ) : (
                          pagedInvitations.map((row) => {
                            const expired = row.expired ?? false;
                            const pendingInvite = row.status === "pending" && !expired;
                            const acceptUrl = copyLinks[row.id];
                            const showCopy = pendingInvite && acceptUrl;
                            const status = invitationStatus(row);

                            return (
                              <tr key={row.id} className={PLATFORM_TABLE_ROW}>
                                <td className={cn(PLATFORM_TABLE_CELL, "text-muted-foreground")}>
                                  <div className="flex min-w-0 items-center gap-3">
                                    <DicebearAvatar
                                      userId={row.email}
                                      avatarStyle={DEFAULT_AVATAR_STYLE}
                                      size={32}
                                      fallbackInitial={row.email}
                                      className="size-8"
                                    />
                                    <div className="min-w-0">
                                      <div>{formatEmptyCell(row.email)}</div>
                                      {showCopy ? (
                                        <p className="mt-1 max-w-xs text-pretty text-xs text-muted-foreground">
                                          {invitationLinkSubline(row.expiresAt)}
                                        </p>
                                      ) : null}
                                    </div>
                                  </div>
                                </td>
                                <td className={cn(PLATFORM_TABLE_CELL, "capitalize text-muted-foreground")}>
                                  {formatEmptyCell(row.role)}
                                </td>
                                <td className={PLATFORM_TABLE_CELL}>
                                  <PlatformStatusLabel label={status.label} variant={status.variant} />
                                </td>
                                <td className={cn(PLATFORM_TABLE_CELL, "tabular-nums text-muted-foreground")}>
                                  {formatExpiry(row.expiresAt)}
                                </td>
                                <td className={PLATFORM_TABLE_CELL}>
                                  {pendingInvite ? (
                                    <div className="flex flex-nowrap items-center gap-2">
                                      {showCopy ? (
                                        <CopyInvitationLinkButton acceptUrl={acceptUrl} disabled={pending} />
                                      ) : null}
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        disabled={pending || loading}
                                        onClick={() => onResend(row)}
                                        className={cn("min-h-10", PRESSABLE)}
                                      >
                                        Resend
                                      </Button>
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="ghost"
                                        disabled={pending || loading}
                                        onClick={() => setRevokeTarget(row)}
                                        className={cn("min-h-10", PRESSABLE)}
                                      >
                                        Revoke
                                      </Button>
                                    </div>
                                  ) : (
                                    formatEmptyCell("")
                                  )}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </PlatformTableShell>
                  </div>
                  <PlatformMobileCardList className="mx-2 border-0 rounded-none">
                    {filteredInvitations.length === 0 ? (
                      <p className="p-4 text-center text-sm text-muted-foreground">{invitationsEmpty}</p>
                    ) : (
                      pagedInvitations.map((row) => {
                        const expired = row.expired ?? false;
                        const pendingInvite = row.status === "pending" && !expired;
                        const acceptUrl = copyLinks[row.id];
                        const showCopy = pendingInvite && acceptUrl;
                        const status = invitationStatus(row);

                        return (
                          <article key={row.id} className="space-y-3 p-4">
                            <div className="flex min-w-0 items-center gap-3">
                              <DicebearAvatar
                                userId={row.email}
                                avatarStyle={DEFAULT_AVATAR_STYLE}
                                size={40}
                                fallbackInitial={row.email}
                                className="size-10"
                              />
                              <div className="min-w-0">
                                <p className="font-medium break-all">{formatEmptyCell(row.email)}</p>
                                {showCopy ? (
                                  <p className="mt-1 text-xs text-pretty text-muted-foreground">
                                    {invitationLinkSubline(row.expiresAt)}
                                  </p>
                                ) : null}
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                              <span className="capitalize text-muted-foreground">{formatEmptyCell(row.role)}</span>
                              <PlatformStatusLabel label={status.label} variant={status.variant} />
                            </div>
                            <p className="text-xs tabular-nums text-muted-foreground">
                              Expires {formatExpiry(row.expiresAt)}
                            </p>
                            {pendingInvite ? (
                              <div className="flex flex-col gap-2 border-t border-[var(--color-border-subtle)] pt-3">
                                {showCopy ? (
                                  <CopyInvitationLinkButton acceptUrl={acceptUrl} disabled={pending} />
                                ) : null}
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  disabled={pending || loading}
                                  onClick={() => onResend(row)}
                                  className={cn("min-h-11 w-full", PRESSABLE)}
                                >
                                  Resend
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  disabled={pending || loading}
                                  onClick={() => setRevokeTarget(row)}
                                  className={cn("min-h-11 w-full", PRESSABLE)}
                                >
                                  Revoke
                                </Button>
                              </div>
                            ) : null}
                          </article>
                        );
                      })
                    )}
                  </PlatformMobileCardList>
                </>
              )
  ;

  // Card layout for the Invitations dialog only; the page's platform table is unchanged.
  const invitationsDialogList =
    invitesLoading && invitations.length === 0 ? (
      <CompanyInvitationsTableSkeleton />
    ) : invitesTrulyEmpty ? (
      <p className="text-pretty px-4 py-8 text-center text-sm text-muted-foreground">No invitations yet.</p>
    ) : filteredInvitations.length === 0 ? (
      <p className="p-6 text-center text-sm text-muted-foreground">{invitationsEmpty}</p>
    ) : (
      <ul className="flex flex-col gap-3 p-4 sm:p-6">
        {pagedInvitations.map((row) => {
          const expired = row.expired ?? false;
          const pendingInvite = row.status === "pending" && !expired;
          const acceptUrl = copyLinks[row.id];
          const showCopy = pendingInvite && acceptUrl;
          const status = invitationStatus(row);

          return (
            <li key={row.id}>
              <article className="flex flex-col gap-4 rounded-2xl border border-[var(--color-border-subtle)] bg-card p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <DicebearAvatar
                      userId={row.email}
                      avatarStyle={DEFAULT_AVATAR_STYLE}
                      size={40}
                      fallbackInitial={row.email}
                      className="size-10 shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="break-all font-medium">{formatEmptyCell(row.email)}</p>
                      {showCopy ? (
                        <p className="mt-0.5 text-xs text-pretty text-muted-foreground">
                          {invitationLinkSubline(row.expiresAt)}
                        </p>
                      ) : null}
                    </div>
                  </div>
                  <div className="shrink-0">
                    <PlatformStatusLabel label={status.label} variant={status.variant} />
                  </div>
                </div>

                <dl className="grid grid-cols-2 gap-3 rounded-xl bg-muted/50 px-3.5 py-3">
                  <div className="min-w-0">
                    <dt className="text-xs text-muted-foreground">Role</dt>
                    <dd className="mt-0.5 text-sm font-medium capitalize">{formatEmptyCell(row.role)}</dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-xs text-muted-foreground">Expires</dt>
                    <dd className="mt-0.5 text-sm font-medium tabular-nums">{formatExpiry(row.expiresAt)}</dd>
                  </div>
                </dl>

                {pendingInvite ? (
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    {showCopy ? (
                      <CopyInvitationLinkButton acceptUrl={acceptUrl} disabled={pending} />
                    ) : null}
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={pending || loading}
                      onClick={() => onResend(row)}
                      className={cn("min-h-10", PRESSABLE)}
                    >
                      <RotateCw aria-hidden="true" className="size-4" />
                      Resend
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="outline"
                      disabled={pending || loading}
                      aria-label={`Revoke invitation for ${row.email}`}
                      onClick={() => setRevokeTarget(row)}
                      className={cn("size-10 text-destructive hover:text-destructive", PRESSABLE)}
                    >
                      <Trash2 aria-hidden="true" className="size-4" />
                    </Button>
                  </div>
                ) : null}
              </article>
            </li>
          );
        })}
      </ul>
    );

  return (
    <div className="flex min-w-0 flex-col gap-5 sm:gap-6">
      {mode === "company" ? <AppHeaderTitleSlot>{renderCompanyAvatars()}</AppHeaderTitleSlot> : null}
      {mode === "company" && seatSummary ? renderCompanyStats(seatSummary) : null}
      <div className="min-w-0 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card">
        {showStatusFilters && mode !== "platform" ? (
          <div role="group" aria-label="Filter by status" className="flex flex-wrap gap-2 px-4 pt-4">
            {(
              [
                { id: "active", label: "Active", count: activeCount },
                { id: "suspended", label: "Suspended", count: suspendedCount },
              ] as const
            ).map((option) => (
              <button
                key={option.id}
                type="button"
                aria-pressed={statusFilter === option.id}
                onClick={() => setStatusFilter(option.id)}
                className={cn(
                  "min-h-10 rounded-full border px-4 text-sm transition-colors",
                  statusFilter === option.id
                    ? "border-foreground bg-foreground font-medium text-background"
                    : "border-[var(--color-border-subtle)] bg-card hover:bg-muted",
                )}
              >
                {option.label} <span className="tabular-nums">({option.count})</span>
              </button>
            ))}
            <button
              type="button"
              onClick={() => setInvitationsOpen(true)}
              className="min-h-10 rounded-full border border-[var(--color-border-subtle)] bg-card px-4 text-sm transition-colors hover:bg-muted"
            >
              Pending invite
              {!invitesLoading ? <span className="tabular-nums"> ({invitations.length})</span> : null}
            </button>
          </div>
        ) : null}
        {mode === "platform" ? renderPlatformToolbar() : (
        <div className="px-4 py-3">
          <PlatformListToolbar
            query={query}
            onQueryChange={onQueryChange}
            pageSize={pageSize}
            onPageSizeChange={onPageSizeChange}
            placeholder="Search name or email"
            searchLabel="Search users"
            filters={mode === "company" ? companyStatusSegment : undefined}
          >
            {capabilities.invite ? (
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={pending}
                  onClick={() => setInvitationsOpen(true)}
                  className={cn("min-h-10", PRESSABLE)}
                >
                  Invitations
                  {!invitesLoading ? (
                    <span className="tabular-nums text-muted-foreground">({invitations.length})</span>
                  ) : null}
                </Button>
              </div>
            ) : null}
          </PlatformListToolbar>
        </div>
        )}

        <section className="border-t border-[var(--color-border-subtle)]">
          {showingInvitations
            ? renderPlatformInvitations()
            : mode === "platform"
              ? renderPlatformUsers()
              : usersLoading && listUsers.length === 0 ? (
            <CompanyUsersTableBodySkeleton />
          ) : usersTrulyEmpty ? (
            <p className="text-pretty px-4 py-4 text-sm text-muted-foreground">No users yet.</p>
          ) : (
            <>
              <div className="hidden md:block">
                <PlatformTableShell
                  embedded
                  horizontalScroll={false}
                  aria-label="Company users"
                >
                <thead>
                  <tr>
                    <th className={PLATFORM_TABLE_HEAD}>Teammate</th>
                    <th className={cn(PLATFORM_TABLE_HEAD, "whitespace-nowrap")}>Role</th>
                    <th className={cn(PLATFORM_TABLE_HEAD, "whitespace-nowrap")}>Status</th>
                    {capabilities.manageStaffPermissions ? (
                      <th className={cn(PLATFORM_TABLE_HEAD, "whitespace-nowrap")}>Modules</th>
                    ) : null}
                    <th className={cn(PLATFORM_TABLE_HEAD, "whitespace-nowrap text-right")}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.length === 0 ? (
                    <PlatformTableEmptyRow colSpan={capabilities.manageStaffPermissions ? 5 : 4}>
                      {usersEmpty}
                    </PlatformTableEmptyRow>
                  ) : (
                    pagedUsers.map((user) => {
                      return (
                        <tr key={user.id} className={PLATFORM_TABLE_ROW}>
                          <td className={PLATFORM_TABLE_CELL}>
                            <div className="flex min-w-0 items-center gap-3">
                              <DicebearAvatar
                                userId={user.id}
                                avatarStyle={user.avatarStyle}
                                size={36}
                                alt=""
                                fallbackInitial={user.name || user.email}
                choice={user.avatar}
                                className={AVATAR_OUTLINE}
                              />
                              <div className="min-w-0">
                                <div className="truncate font-medium">{formatEmptyCell(user.name)}</div>
                                <div className="truncate text-sm text-muted-foreground">
                                  {formatEmptyCell(user.email)}
                                </div>
                                <UserTagBadges department={user.department} roleTags={user.roleTags} />
                              </div>
                            </div>
                          </td>
                          <td className={PLATFORM_TABLE_CELL}>
                            {canChangeRole(user) ? (
                              <div className="w-40 min-w-0 whitespace-nowrap">
                                <ErpDropdown
                                  value={user.role === "staff" ? "staff" : "admin"}
                                  onChange={(role) => onChangeRole(user, role)}
                                  options={ROLE_OPTIONS}
                                  size="md"
                                  compact
                                  truncateLabel
                                  aria-label={`Role for ${user.email}`}
                                  disabled={pending}
                                  className={ROLE_SELECT}
                                />
                              </div>
                            ) : (
                              <span className="capitalize text-muted-foreground">{user.role}</span>
                            )}
                          </td>
                          <td className={PLATFORM_TABLE_CELL}>
                            <PlatformStatusLabel
                              label={user.active ? "Active" : "Inactive"}
                              variant={user.active ? "success" : "muted"}
                            />
                          </td>
                          {capabilities.manageStaffPermissions ? (
                            <td className={PLATFORM_TABLE_CELL}>
                              <UserModulesMenu
                                userLabel={user.name || user.email}
                                role={user.role}
                                assignments={staffAssignmentsForRow(user)}
                                orgPolicies={orgPolicies}
                                disabled={pending}
                                onToggle={(groupId, enabled) =>
                                  onToggleUserModuleGroup(user, groupId, enabled)
                                }
                              />
                            </td>
                          ) : null}
                          <td className={PLATFORM_TABLE_CELL}>{renderUserActions(user)}</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
                </PlatformTableShell>
              </div>

              <PlatformMobileCardList className="border-0 rounded-none">
                {filteredUsers.length === 0 ? (
                  <p className="p-4 text-sm text-muted-foreground text-pretty">{usersEmpty}</p>
                ) : (
                  pagedUsers.map((user) => {
                    return (
                      <article key={user.id} className="space-y-3 p-4">
                        <div className="flex min-w-0 items-center gap-3">
                          <DicebearAvatar
                            userId={user.id}
                            avatarStyle={user.avatarStyle}
                            size={40}
                            alt=""
                            fallbackInitial={user.name || user.email}
                choice={user.avatar}
                            className={AVATAR_OUTLINE}
                          />
                          <div className="min-w-0 flex-1">
                            <p className="font-medium break-words">{formatEmptyCell(user.name)}</p>
                            <p className="text-sm text-muted-foreground break-all">
                              {formatEmptyCell(user.email)}
                            </p>
                            <UserTagBadges department={user.department} roleTags={user.roleTags} />
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          {canChangeRole(user) ? (
                            <div className="min-w-[8rem] flex-1">
                              <ErpDropdown
                                value={user.role === "staff" ? "staff" : "admin"}
                                onChange={(role) => onChangeRole(user, role)}
                                options={ROLE_OPTIONS}
                                size="md"
                                compact
                                truncateLabel
                                aria-label={`Role for ${user.email}`}
                                disabled={pending}
                                className={cn(ROLE_SELECT, "w-full")}
                              />
                            </div>
                          ) : (
                            <span className="capitalize text-sm text-muted-foreground">{user.role}</span>
                          )}
                          <PlatformStatusLabel
                            label={user.active ? "Active" : "Inactive"}
                            variant={user.active ? "success" : "muted"}
                          />
                        </div>
                        {capabilities.manageStaffPermissions ? (
                          <UserModulesMenu
                            userLabel={user.name || user.email}
                            role={user.role}
                            assignments={staffAssignmentsForRow(user)}
                            orgPolicies={orgPolicies}
                            disabled={pending}
                            onToggle={(groupId, enabled) =>
                              onToggleUserModuleGroup(user, groupId, enabled)
                            }
                          />
                        ) : null}
                        {renderUserActions(user, "stack")}
                      </article>
                    );
                  })
                )}
              </PlatformMobileCardList>

              {!usersLoading && filteredUsers.length > 0 ? (
                <div className="px-4 py-3">
                  <PlatformListFooter
                    page={safeUsersPage}
                    pageSize={size}
                    total={filteredUsers.length}
                    onPage={setUsersPage}
                  />
                </div>
              ) : null}
            </>
          )}
        </section>
      </div>

      {mode === "company" && capabilities.invite ? (
        <CompanyOnboardCard
          tagFields={<UserTagsFields value={onboardTags} onChange={setOnboardTags} disabled={pending} />}
          formRef={onboardFormRef}
          onSubmit={onInvite}
          inviteMode={inviteMode}
          onInviteModeChange={changeOnboardMode}
          email={onboardEmail}
          onEmailChange={clearingServerError(setOnboardEmail)}
          createName={createName}
          onCreateNameChange={clearingServerError(setCreateName)}
          createPassword={createPassword}
          onCreatePasswordChange={clearingServerError(setCreatePassword)}
          createConfirm={createConfirm}
          onCreateConfirmChange={clearingServerError(setCreateConfirm)}
          requirePasswordChange={createRequirePasswordChange}
          onRequirePasswordChangeChange={setCreateRequirePasswordChange}
          invitePhone={invitePhone}
          onInvitePhoneChange={clearingServerError((value: string) =>
            setInvitePhone(formatPhoneInputAsYouType(value)),
          )}
          inviteRole={inviteRole}
          onInviteRoleChange={setInviteRole}
          showRolePicker={!capabilities.adminsOnly}
          moduleGroups={visibleModuleGroups}
          selectedModules={inviteModules}
          onToggleModule={toggleOnboardModule}
          avatar={onboardAvatar}
          onAvatarChange={setOnboardAvatar}
          avatarSeeds={avatarSeeds}
          onShuffleAvatars={shuffleOnboardAvatars}
          errors={onboardErrors}
          onFieldBlur={touchOnboardField}
          formError={onboardFormError}
          pending={pending}
          seatFull={seatFull}
          onCancel={resetOnboard}
        />
      ) : null}

      <Dialog open={Boolean(tagTarget)} onOpenChange={(open) => { if (!open && !pending) setTagTarget(null); }}>
        <DialogContent className="flex h-[100dvh] max-h-[100dvh] w-full max-w-full flex-col overflow-y-auto rounded-none md:h-auto md:max-h-[90dvh] md:max-w-lg md:rounded-[var(--radius-card)]">
          <DialogHeader><DialogTitle>{t("teamAccess.editTags")}</DialogTitle><DialogDescription>{tagTarget?.name}</DialogDescription></DialogHeader>
          <UserTagsFields value={tagDraft} onChange={setTagDraft} disabled={pending} />
          <DialogFooter className="mt-auto flex-row gap-2 pt-4 md:mt-0">
            <Button type="button" variant="outline" disabled={pending} onClick={() => setTagTarget(null)}>{t("teamAccess.cancel")}</Button>
            <Button type="button" disabled={pending} onClick={() => {
              if (!tagTarget) return;
              const userId = tagTarget.id;
              start(async () => {
                const result = mode === "platform"
                  ? await setCompanyUserTagsForSuperadmin(tenantId, userId, tagDraft)
                  : await setCompanyUserTagsForTenant(userId, tagDraft);
                if (!result.ok) { toast.error(result.message); return; }
                setUsers((current) => current.map((user) => user.id === userId ? { ...user, ...tagDraft } : user));
                setTagTarget(null);
                toast.success(t("teamAccess.tagsSaved"));
                router.refresh({ feedback: "silent" });
              });
            }}>{t("teamAccess.save")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={inviteOpen}
        onOpenChange={(open) => {
          if (!pending) setInviteOpen(open);
        }}
      >
        <DialogContent className="sm:max-w-md" showCloseButton={!pending}>
          <DialogHeader>
            <DialogTitle className="text-balance">{mode === "company" ? "Add a teammate" : capabilities.adminsOnly ? "Invite a company admin" : "Invite a user"}</DialogTitle>
            <DialogDescription className="text-pretty">
              {isCreateNow
                ? "Create the account now with a temporary password. Modules you tick are available right away."
                : "Send an email invitation to join this company."}
            </DialogDescription>
          </DialogHeader>
          <form className="grid gap-4" onSubmit={onInvite} noValidate>
            {mode === "company" ? (
              <div
                role="radiogroup"
                aria-label="How to add the teammate"
                className="grid grid-cols-2 gap-1 rounded-[var(--radius-card)] bg-muted/60 p-1"
              >
                {([
                  { id: "create", label: "Create now" },
                  { id: "invite", label: "Send invite" },
                ] as const).map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    aria-checked={inviteMode === option.id}
                    disabled={pending}
                    onClick={() => changeOnboardMode(option.id)}
                    className={cn(
                      "min-h-10 rounded-[var(--radius-card)] text-sm transition-colors",
                      inviteMode === option.id ? "bg-card font-medium shadow-sm" : "text-muted-foreground",
                    )}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            ) : null}
            {onboardFormError ? (
              <div
                role="alert"
                className="rounded-[var(--radius-field)] border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive"
              >
                {onboardFormError}
              </div>
            ) : null}
            {isCreateNow ? (
              <Field data-onboard-field="name" data-invalid={Boolean(onboardErrors.name) || undefined}>
                <FieldLabel htmlFor="createName">Name</FieldLabel>
                <Input
                  id="createName"
                  value={createName}
                  onChange={(event) => clearingServerError(setCreateName)(event.target.value)}
                  onBlur={() => touchOnboardField("name")}
                  disabled={pending}
                  aria-invalid={Boolean(onboardErrors.name) || undefined}
                  aria-describedby={onboardErrors.name ? onboardErrorId("name", "dialog") : undefined}
                  className="h-10 min-h-10"
                  autoFocus
                />
                <OnboardFieldError scope="dialog" field="name" message={onboardErrors.name} />
              </Field>
            ) : null}
            <Field data-onboard-field="email" data-invalid={Boolean(onboardErrors.email) || undefined}>
              <FieldLabel htmlFor="inviteEmail">Email</FieldLabel>
              <Input
                id="inviteEmail"
                name="email"
                type="email"
                inputMode="email"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                value={onboardEmail}
                onChange={(event) => clearingServerError(setOnboardEmail)(event.target.value)}
                onBlur={() => touchOnboardField("email")}
                disabled={pending}
                aria-invalid={Boolean(onboardErrors.email) || undefined}
                aria-describedby={onboardErrors.email ? onboardErrorId("email", "dialog") : undefined}
                className="h-10 min-h-10"
                autoFocus={!isCreateNow}
              />
              <OnboardFieldError scope="dialog" field="email" message={onboardErrors.email} />
            </Field>
            {isCreateNow ? (
              <>
                <OnboardPasswordField
                  field="password"
                  scope="dialog"
                  id="createPassword"
                  name="password"
                  label="Temporary password"
                  value={createPassword}
                  onChange={clearingServerError(setCreatePassword)}
                  onBlur={() => touchOnboardField("password")}
                  disabled={pending}
                  error={onboardErrors.password}
                  inputClassName="h-10 min-h-10"
                  requirementsId="dialog-password-requirements"
                />
                <Field data-onboard-field="confirm" data-invalid={Boolean(onboardErrors.confirm) || undefined}>
                  <FieldLabel htmlFor="createConfirm">Confirm password</FieldLabel>
                  <PasswordInput
                    id="createConfirm"
                    name="confirm"
                    autoComplete="new-password"
                    value={createConfirm}
                    onChange={(event) => clearingServerError(setCreateConfirm)(event.target.value)}
                    onBlur={() => touchOnboardField("confirm")}
                    required
                    disabled={pending}
                    invalid={Boolean(onboardErrors.confirm)}
                    aria-describedby={
                      onboardErrors.confirm ? onboardErrorId("confirm", "dialog") : undefined
                    }
                    className="h-10 min-h-10"
                  />
                  <OnboardFieldError scope="dialog" field="confirm" message={onboardErrors.confirm} />
                </Field>
                <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm">
                  <Checkbox
                    checked={createRequirePasswordChange}
                    disabled={pending}
                    onCheckedChange={(next) => setCreateRequirePasswordChange(next === true)}
                    className="mt-0.5"
                  />
                  <span className="flex flex-col gap-0.5">
                    <span className="font-medium">Require a password change at first sign-in</span>
                    <span className="text-xs text-muted-foreground">
                      {createRequirePasswordChange
                        ? "They set their own password the first time they sign in."
                        : "They can keep this temporary password and use the ERP right away."}
                    </span>
                  </span>
                </label>
              </>
            ) : (
              <>
                <Field data-onboard-field="phone" data-invalid={Boolean(onboardErrors.phone) || undefined}>
                  <FieldLabel htmlFor="invitePhone">WhatsApp number</FieldLabel>
                  <Input
                    id="invitePhone"
                    name="phone"
                    value={invitePhone}
                    onChange={(event) =>
                      clearingServerError((value: string) => setInvitePhone(formatPhoneInputAsYouType(value)))(
                        event.target.value,
                      )
                    }
                    onBlur={() => touchOnboardField("phone")}
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="Optional, 03xx xxxxxxx"
                    disabled={pending}
                    aria-invalid={Boolean(onboardErrors.phone) || undefined}
                    aria-describedby={onboardErrors.phone ? onboardErrorId("phone", "dialog") : undefined}
                    className="h-10 min-h-10"
                  />
                  <OnboardFieldError scope="dialog" field="phone" message={onboardErrors.phone} />
                </Field>
                {capabilities.adminsOnly ? null : (
                <Field>
                  <FieldLabel htmlFor="inviteRole">Role</FieldLabel>
                  <ErpDropdown
                    id="inviteRole"
                    value={inviteRole}
                    onChange={(v) => setInviteRole(v as "admin" | "staff")}
                    options={ROLE_OPTIONS}
                    aria-label="Invitation role"
                    disabled={pending}
                    size="md"
                    compact
                    truncateLabel
                    className={ROLE_SELECT}
                  />
                </Field>
                )}
              </>
            )}
            <UserTagsFields value={onboardTags} onChange={setOnboardTags} disabled={pending} />
            {(isCreateNow || inviteRole === "staff") && visibleModuleGroups.length > 0 ? (
              <fieldset
                className="grid gap-2"
                disabled={pending}
                data-onboard-field="modules"
                aria-invalid={Boolean(onboardErrors.modules) || undefined}
                aria-describedby={onboardErrors.modules ? onboardErrorId("modules", "dialog") : undefined}
              >
                <legend className="text-sm font-medium">Modules</legend>
                <div className="grid grid-cols-2 gap-2">
                  {visibleModuleGroups.map((group) => (
                    <label key={group.id} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                      <Checkbox
                        checked={inviteModules.includes(group.id)}
                        onCheckedChange={(next) => toggleOnboardModule(group.id, next === true)}
                      />
                      {group.label}
                    </label>
                  ))}
                </div>
                <OnboardFieldError scope="dialog" field="modules" message={onboardErrors.modules} />
              </fieldset>
            ) : null}
            {seatFull ? (
              <p role="status" className="rounded-[var(--radius-field)] bg-muted/60 px-4 py-3 text-sm text-muted-foreground">
                {ONBOARD_SEAT_FULL_MESSAGE}
              </p>
            ) : null}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                className={cn("min-h-10", PRESSABLE)}
                onClick={() => setInviteOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={pending || seatFull} className={cn("min-h-10", PRESSABLE)}>
                {isCreateNow
                  ? pending
                    ? "Creating…"
                    : "Create teammate"
                  : pending
                    ? "Sending…"
                    : "Send invitation"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={invitationsOpen} onOpenChange={setInvitationsOpen}>
        <DialogContent className="flex max-h-[100dvh] w-full max-w-full flex-col gap-0 overflow-hidden rounded-none border-0 p-0 sm:max-h-[min(90dvh,40rem)] sm:max-w-3xl sm:rounded-[var(--radius-card)] sm:border">
          <DialogHeader className="border-b border-[var(--color-border-subtle)] px-6 py-4">
            <DialogTitle className="text-balance">Invitations</DialogTitle>
          </DialogHeader>
          <div className="px-6 py-3">
            <Input
              type="search"
              value={invitationQuery}
              onChange={(event) => onInvitationQueryChange(event.target.value)}
              placeholder="Search email"
              className={cn(PLATFORM_TOOLBAR_CONTROL, "w-full")}
              aria-label="Search invitations"
            />
          </div>
        <div className="min-h-0 flex-1 overflow-y-auto bg-muted/30">{invitationsDialogList}</div>
          {!invitesLoading && filteredInvitations.length > 0 ? (
            <div className="border-t border-[var(--color-border-subtle)] px-6 py-3">
              <PlatformListFooter
                page={safeInvitesPage}
                pageSize={size}
                total={filteredInvitations.length}
                onPage={setInvitesPage}
              />
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(activeConfirm)}
        onOpenChange={(open) => {
          if (!open) setActiveConfirm(null);
        }}
        title={
          activeConfirm?.next
            ? `Reactivate ${activeConfirm.user.email}?`
            : `Deactivate ${activeConfirm?.user.email ?? "user"}?`
        }
        description={
          activeConfirm?.next
            ? "This user will be able to sign in again."
            : "This user will not be able to sign in. Company data is kept."
        }
        confirmLabel={activeConfirm?.next ? "Reactivate" : "Deactivate"}
        confirmVariant={activeConfirm?.next ? "default" : "destructive"}
        pending={pending}
        onConfirm={confirmToggleActive}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title={`Delete ${deleteTarget?.email ?? "account"}?`}
        description="This removes the login and its permissions. Sales and purchase records stay. This cannot be undone."
        confirmLabel="Delete account"
        confirmVariant="destructive"
        pending={pending}
        onConfirm={confirmDeleteUser}
      />

      <ConfirmDialog
        open={Boolean(revokeTarget)}
        onOpenChange={(open) => {
          if (!open) setRevokeTarget(null);
        }}
        title={revokeTarget ? `Revoke invitation for ${revokeTarget.email}?` : "Revoke invitation?"}
        confirmLabel="Revoke"
        confirmVariant="destructive"
        pending={pending}
        onConfirm={confirmRevokeInvitation}
      />

      <Dialog
        open={Boolean(passwordTarget)}
        onOpenChange={(open) => {
          if (!open && !pending) {
            setPasswordTarget(null);
            setPasswordValue("");
          }
        }}
      >
        <DialogContent className="sm:max-w-md" showCloseButton={!pending}>
          <DialogHeader>
            <DialogTitle className="text-balance">Reset password</DialogTitle>
            <DialogDescription className="text-pretty">
              {passwordTarget
                ? `Set a new password for ${passwordTarget.email} (8+ characters with a letter and number).`
                : null}
            </DialogDescription>
          </DialogHeader>
          <form
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              submitPasswordReset();
            }}
          >
            <Field>
              <FieldLabel htmlFor="newPassword">New password</FieldLabel>
              <PasswordInput
                id="newPassword"
                name="newPassword"
                autoComplete="new-password"
                required
                value={passwordValue}
                onChange={(e) => setPasswordValue(e.target.value)}
                disabled={pending}
                className="h-10 min-h-10"
              />
              <div className="mt-3 space-y-3">
                <PasswordStrengthMeter password={passwordValue} />
                <PasswordRequirements password={passwordValue} />
              </div>
            </Field>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                className={cn("min-h-10", PRESSABLE)}
                onClick={() => {
                  setPasswordTarget(null);
                  setPasswordValue("");
                }}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={pending || !isPasswordPolicyMet(passwordValue.trim())}
                className={cn("min-h-10", PRESSABLE)}
              >
                Save password
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
