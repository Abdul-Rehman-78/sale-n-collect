"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { Command as CommandPrimitive } from "cmdk";
import { toast } from "sonner";
import {
  Clock,
  FileDown,
  Globe,
  LayoutGrid,
  Link2,
  ListOrdered,
  Loader2,
  Moon,
  PanelLeftClose,
  Pin,
  PinOff,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Sun,
  X,
} from "lucide-react";
import { logout } from "@/actions/auth";
import { useI18n } from "@/components/language-provider";
import { useTheme } from "@/components/theme-provider";
import { useErpAssistantChrome } from "@/components/erp-assistant-chrome";
import { useSidebarLayoutOptional } from "@/components/sidebar-layout-provider";
import { GeminiMark } from "@/components/ui/gemini-mark";
import { CalculatorPreviewCard } from "@/components/ui/command-palette/calculator-card";
import {
  AskAiHandoffRow,
  CompanyHitRow,
  DocumentHitRow,
  HsHitRow,
  InsightsJumpRow,
  ItemHitRow,
  NavEntryRow,
  PartyHitRow,
  ReceivableHitRow,
  SimpleActionRow,
  WhatsAppHitRow,
} from "@/components/ui/command-palette/result-rows";
import { dispatchInsightsCommand } from "@/lib/command-palette-bridge";
import { buildInsightsCommandItems } from "@/lib/insights-hub/command-index";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { useLiveCommandSearch } from "@/components/ui/command-palette/use-live-command-search";
import { evaluateCommandCalc } from "@/lib/command-palette-calc";
import {
  detectSmartIntents,
  ERP_ROUTE_SYNONYMS,
  getCommandSubPages,
  getContextualSuggestions,
  looksLikeAiQuestion,
  parseCommandInput,
  scoreCommandMatch,
} from "@/lib/command-palette-intent";
import type {
  CommandCompanyHit,
  CommandDocumentHit,
  CommandHsHit,
  CommandItemHit,
  CommandPartyHit,
  CommandReceivableHit,
  CommandSearchMode,
  CommandSearchScope,
  CommandWhatsAppHit,
} from "@/lib/command-search-types";
import { APP_LOCALES, LOCALE_NATIVE_LABELS, localeToDir } from "@/lib/i18n/locale";
import type { NavEntry, QuickCreateDef } from "@/lib/sidebar-entries";
import { toggleThemeWithAnimation } from "@/lib/theme-transition";
import { useCommandRecents, type CommandRecentKind } from "@/lib/use-command-recents";
import { cn } from "@/lib/utils";

type WorkspaceActionDef = {
  id: string;
  label: string;
  subtitle?: string;
  icon: typeof Sun;
  keywords: string[];
  badge?: string;
  run: () => void;
};

type ItemMeta =
  | { kind: "page"; href: string; pinned: boolean; canPin: boolean }
  | { kind: "document"; doc: CommandDocumentHit }
  | { kind: "party"; copyValue: string }
  | { kind: "item"; copyValue: string }
  | { kind: "hs"; copyValue: string }
  | { kind: "calc"; copyValue: string }
  | { kind: "ai" }
  | { kind: "other" };

const GROUP_CLASS =
  "overflow-hidden px-1.5 py-1 text-foreground [&_[cmdk-group-heading]]:flex [&_[cmdk-group-heading]]:items-center [&_[cmdk-group-heading]]:justify-between [&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-[11.5px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:tracking-[0.01em] [&_[cmdk-group-heading]]:text-[var(--color-muted-on-field)]";

/** Upgraded Copilot Glass Cmd/Ctrl+K Command Hub. */
export function SidebarSearchDialog({
  open,
  onOpenChange,
  userId,
  tenantId = null,
  pathname,
  entries,
  pinned,
  pins,
  onTogglePin,
  create,
  onGo,
  onToggleCollapse,
  onDismissDrawer,
  assistantEnabled = false,
  searchMode = "erp",
  permissionKeys,
  permissionBypass = false,
  initialQuery,
  initialScope,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userId: string;
  tenantId?: string | null;
  pathname: string;
  entries: NavEntry[];
  pinned: NavEntry[];
  pins: string[];
  onTogglePin: (href: string) => void;
  create: QuickCreateDef[];
  onGo: (href: string) => void;
  onToggleCollapse?: () => void;
  onDismissDrawer?: () => void;
  assistantEnabled?: boolean;
  searchMode?: CommandSearchMode;
  permissionKeys?: PermissionKey[];
  permissionBypass?: boolean;
  initialQuery?: string;
  initialScope?: CommandSearchScope;
}) {
  const { t, locale, setLocale } = useI18n();
  const { resolvedTheme, setTheme } = useTheme();
  const assistantChrome = useErpAssistantChrome();
  const layoutEditor = useSidebarLayoutOptional();
  const storageScope =
    searchMode === "platform"
      ? `${userId}:platform`
      : tenantId
        ? `${userId}:${tenantId}`
        : `${userId}:erp`;
  const { visits, queries, recordVisit, removeVisit, clearVisits, recordQuery } = useCommandRecents(storageScope);

  const [query, setQuery] = useState("");
  const [explicitScope, setExplicitScope] = useState<CommandSearchScope>("all");
  const [selectedValue, setSelectedValue] = useState("");
  const [isApple, setIsApple] = useState(true);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setIsApple(/(Mac|iPhone|iPad|iPod)/i.test(navigator.platform || navigator.userAgent));
  }, []);

  useEffect(() => {
    if (!open) return;
    if (initialQuery !== undefined) {
      setQuery(initialQuery);
    }
    if (initialScope !== undefined) {
      setExplicitScope(initialScope);
    }
  }, [open, initialQuery, initialScope]);

  const modKey = isApple ? "⌘" : "Ctrl+";
  const pinSet = useMemo(() => new Set(pins), [pins]);
  const entryByHref = useMemo(() => new Map(entries.map((entry) => [entry.href, entry])), [entries]);
  const searchablePages = useMemo(
    () => (searchMode === "erp" ? [...entries, ...getCommandSubPages(entries)] : entries),
    [searchMode, entries],
  );
  const searchableEntryByHref = useMemo(
    () => new Map(searchablePages.map((entry) => [entry.href, entry])),
    [searchablePages],
  );
  const availableHrefs = useMemo(() => new Set(entries.map((entry) => entry.href)), [entries]);

  const aiAllowed = searchMode === "erp" && assistantEnabled && Boolean(assistantChrome?.allowed);
  const allowedPrefixScopes = useMemo<ReadonlySet<CommandSearchScope>>(() => {
    if (searchMode === "platform") {
      return new Set<CommandSearchScope>(["actions"]);
    }
    const scopes: CommandSearchScope[] = ["documents", "parties", "items", "collections", "actions"];
    if (aiAllowed) scopes.push("ai");
    return new Set<CommandSearchScope>(scopes);
  }, [searchMode, aiAllowed]);

  const { effectiveScope, cleanQuery, prefixTriggered } = useMemo(
    () => parseCommandInput(query, explicitScope, allowedPrefixScopes),
    [query, explicitScope, allowedPrefixScopes],
  );
  const searching = cleanQuery.length > 0;

  const { data: live, loading: liveLoading } = useLiveCommandSearch({
    open,
    query: cleanQuery,
    scope: effectiveScope,
    mode: searchMode,
    cacheScope: storageScope,
  });

  const calcResult = useMemo(
    () => (effectiveScope === "all" || effectiveScope === "actions" ? evaluateCommandCalc(cleanQuery, locale) : null),
    [cleanQuery, effectiveScope, locale],
  );

  const scopeOptions = useMemo(() => {
    if (searchMode === "platform") {
      return [
        { id: "all" as const, label: t("cmdk.scopeAll"), count: undefined },
        {
          id: "companies" as const,
          label: t("cmdk.scopeCompanies"),
          count: searching ? live.companies.length : undefined,
        },
        { id: "pages" as const, label: t("cmdk.scopePages"), count: undefined },
        { id: "actions" as const, label: t("cmdk.scopeActions"), count: undefined },
      ];
    }
    return [
      { id: "all" as const, label: t("cmdk.scopeAll"), count: undefined },
      { id: "pages" as const, label: t("cmdk.scopePages"), count: undefined },
      {
        id: "documents" as const,
        label: `# ${t("cmdk.scopeDocuments")}`,
        count: searching ? live.documents.length : undefined,
      },
      {
        id: "parties" as const,
        label: `@ ${t("cmdk.scopeParties")}`,
        count: searching ? live.parties.length : undefined,
      },
      {
        id: "items" as const,
        label: `$ ${t("cmdk.scopeItems")}`,
        count: searching ? live.items.length + live.hsCodes.length : undefined,
      },
      {
        id: "collections" as const,
        label: `! ${t("cmdk.scopeCollections")}`,
        count: searching ? live.receivables.length : undefined,
      },
      { id: "actions" as const, label: `> ${t("cmdk.scopeActions")}`, count: undefined },
    ];
  }, [searchMode, t, searching, live]);

  const closePalette = useCallback(() => {
    onOpenChange(false);
    setQuery("");
    setExplicitScope("all");
  }, [onOpenChange]);

  const navigateTo = useCallback(
    (
      href: string,
      visitMeta?: { title: string; subtitle?: string; kind: CommandRecentKind },
    ) => {
      if (visitMeta) {
        recordVisit({ href, ...visitMeta });
      }
      if (cleanQuery.length >= 2) {
        recordQuery(cleanQuery);
      }
      closePalette();
      onGo(href);
    },
    [recordVisit, recordQuery, cleanQuery, closePalette, onGo],
  );

  const copyText = useCallback(
    async (value: string, label?: string) => {
      if (!value) return;
      try {
        await navigator.clipboard.writeText(value);
        toast.success(label ? `${t("cmdk.copied")}: ${label}` : t("cmdk.copied"));
      } catch {
        toast.error(t("cmdk.copyFailed"));
      }
    },
    [t],
  );

  const workspaceActions = useMemo<WorkspaceActionDef[]>(() => {
    const isDark = resolvedTheme === "dark";
    const list: WorkspaceActionDef[] = [
      {
        id: "action-theme",
        label: isDark ? t("cmdk.actionToggleLight") : t("cmdk.actionToggleDark"),
        subtitle: t("cmdk.workspaceActionHint"),
        icon: isDark ? Sun : Moon,
        keywords: ["theme", "dark", "light", "mode", "night", "appearance"],
        run: () => {
          closePalette();
          void toggleThemeWithAnimation(setTheme, isDark ? "light" : "dark");
        },
      },
    ];

    for (const targetLocale of APP_LOCALES) {
      if (targetLocale === locale) continue;
      list.push({
        id: `action-locale-${targetLocale}`,
        label: `${t("cmdk.actionSwitchLanguage")}: ${LOCALE_NATIVE_LABELS[targetLocale]}`,
        icon: Globe,
        keywords: ["language", "locale", "urdu", "roman", "english", "rtl", "zaban", LOCALE_NATIVE_LABELS[targetLocale]],
        run: () => {
          closePalette();
          setLocale(targetLocale);
        },
      });
    }

    const currentEntry = entryByHref.get(pathname);
    if (currentEntry && searchMode === "erp") {
      const currentlyPinned = pinSet.has(currentEntry.href);
      list.push({
        id: "action-pin-current",
        label: currentlyPinned ? t("cmdk.actionUnpinCurrent") : t("cmdk.actionPinCurrent"),
        subtitle: currentEntry.title,
        icon: currentlyPinned ? PinOff : Pin,
        keywords: ["pin", "unpin", "bookmark", "favorite", currentEntry.title],
        run: () => {
          onTogglePin(currentEntry.href);
          toast.success(currentlyPinned ? t("sidebar.unpin") : t("sidebar.pin"));
          closePalette();
        },
      });
    }

    if (onToggleCollapse) {
      list.push({
        id: "action-toggle-sidebar",
        label: t("cmdk.actionToggleSidebar"),
        icon: PanelLeftClose,
        keywords: ["sidebar", "collapse", "expand", "rail", "menu"],
        run: () => {
          closePalette();
          onToggleCollapse();
        },
      });
    }

    if (layoutEditor && searchMode === "erp") {
      list.push({
        id: "action-customize-sidebar",
        label: t("cmdk.actionCustomizeSidebar"),
        icon: ListOrdered,
        keywords: ["reorder", "customize", "sidebar", "order", "drag"],
        run: () => {
          closePalette();
          layoutEditor.startEditing();
        },
      });
    }

    list.push({
      id: "action-copy-link",
      label: t("cmdk.actionCopyPageLink"),
      icon: Link2,
      keywords: ["copy", "link", "url", "share"],
      run: () => {
        closePalette();
        void copyText(window.location.href);
      },
    });

    if (aiAllowed && assistantChrome) {
      list.push({
        id: "action-open-ai",
        label: t("cmdk.actionOpenAi"),
        subtitle: t("cmdk.askAiSubtitle"),
        icon: Sparkles,
        keywords: ["ai", "assistant", "copilot", "ask", "gemini", "help"],
        run: () => {
          closePalette();
          onDismissDrawer?.();
          assistantChrome.askQuestion("");
        },
      });
    }

    if ((pathname === "/ai" || pathname.startsWith("/ai/")) && searchMode === "erp") {
      list.push(
        {
          id: "action-insights-customize",
          label: t("cmdk.insightsCustomize"),
          subtitle: t("cmdk.insightsActionHint"),
          icon: LayoutGrid,
          keywords: ["insights", "customize", "layout", "drag", "widgets", "arrange"],
          run: () => {
            closePalette();
            dispatchInsightsCommand("customize");
          },
        },
        {
          id: "action-insights-mode",
          label: t("cmdk.insightsToggleMode"),
          icon: SlidersHorizontal,
          keywords: ["insights", "smart", "custom", "mode", "dynamic"],
          run: () => {
            closePalette();
            dispatchInsightsCommand("toggle-mode");
          },
        },
        {
          id: "action-insights-refresh",
          label: t("cmdk.insightsRefresh"),
          icon: RefreshCw,
          keywords: ["insights", "refresh", "reload", "sync", "update"],
          run: () => {
            closePalette();
            dispatchInsightsCommand("refresh");
          },
        },
        {
          id: "action-insights-reset",
          label: t("cmdk.insightsResetLayout"),
          icon: RotateCcw,
          keywords: ["insights", "reset", "default", "layout"],
          run: () => {
            closePalette();
            dispatchInsightsCommand("reset-layout");
          },
        },
      );
      if (permissionBypass || permissionKeys?.includes("main.ai.report" as PermissionKey)) {
        list.push({
          id: "action-insights-export",
          label: t("cmdk.insightsExport"),
          icon: FileDown,
          keywords: ["insights", "export", "report", "pdf", "excel"],
          run: () => {
            closePalette();
            dispatchInsightsCommand("export-report");
          },
        });
      }
    }

    return list;
  }, [
    resolvedTheme,
    t,
    locale,
    entryByHref,
    pathname,
    searchMode,
    pinSet,
    onToggleCollapse,
    onDismissDrawer,
    layoutEditor,
    aiAllowed,
    assistantChrome,
    closePalette,
    setTheme,
    setLocale,
    onTogglePin,
    copyText,
    permissionBypass,
    permissionKeys,
  ]);

  const insightsJumpItems = useMemo(
    () => (searchMode === "erp" ? buildInsightsCommandItems(permissionKeys, permissionBypass) : []),
    [searchMode, permissionKeys, permissionBypass],
  );

  const rankedInsights = useMemo(() => {
    if (searchMode !== "erp" || insightsJumpItems.length === 0) return [];
    if (effectiveScope !== "all" && effectiveScope !== "pages") return [];
    if (!searching) return [];
    return insightsJumpItems
      .map((item) => ({
        item,
        score: scoreCommandMatch(cleanQuery, item.title, [item.subtitle, item.badge, ...item.keywords]),
      }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 5)
      .map((entry) => entry.item);
  }, [searchMode, insightsJumpItems, effectiveScope, searching, cleanQuery]);

  const rankedPages = useMemo(() => {
    if (effectiveScope !== "all" && effectiveScope !== "pages") return [];
    if (!searching) return [];
    return searchablePages
      .map((entry) => {
        const synonyms = ERP_ROUTE_SYNONYMS[entry.href] ?? [];
        const score = scoreCommandMatch(cleanQuery, entry.title, [entry.parent, entry.href, ...synonyms]);
        return { entry, score };
      })
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score || a.entry.title.localeCompare(b.entry.title))
      .slice(0, effectiveScope === "pages" ? 16 : 7)
      .map((item) => item.entry);
  }, [effectiveScope, searching, searchablePages, cleanQuery]);

  const rankedCreate = useMemo(() => {
    if (effectiveScope !== "all" && effectiveScope !== "actions") return [];
    if (!searching) return create.slice(0, 5);
    return create
      .map((def) => {
        const label = t(def.labelKey);
        const score = scoreCommandMatch(cleanQuery, label, ["new", "create", "add", def.href, ...(def.keywords ?? [])]);
        return { def, label, score };
      })
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((item) => item.def);
  }, [effectiveScope, searching, create, t, cleanQuery]);

  const rankedActions = useMemo(() => {
    if (effectiveScope !== "all" && effectiveScope !== "actions") return [];
    if (!searching) return workspaceActions.slice(0, 4);
    return workspaceActions
      .map((action) => ({
        action,
        score: scoreCommandMatch(cleanQuery, action.label, action.keywords),
      }))
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((item) => item.action);
  }, [effectiveScope, searching, workspaceActions, cleanQuery]);

  const smartIntents = useMemo(() => {
    if (searchMode !== "erp") return [];
    if (effectiveScope !== "all" && effectiveScope !== "collections" && effectiveScope !== "actions") return [];
    return detectSmartIntents(cleanQuery, availableHrefs);
  }, [searchMode, effectiveScope, cleanQuery, availableHrefs]);

  const contextualSuggestions = useMemo(() => {
    if (searching) return [];
    return getContextualSuggestions(pathname, entries, create);
  }, [searching, pathname, entries, create]);

  const filteredVisits = useMemo(() => {
    if (searching) return [];
    return visits.filter((visit) => {
      if (searchMode === "platform") return visit.href.startsWith("/superadmin");
      if (visit.href.startsWith("/superadmin")) return false;
      if (visit.kind === "page") return availableHrefs.has(visit.href.split("?")[0] ?? visit.href);
      if (visit.kind === "document") {
        const match = /^\/docs\/([^/?#]+)/.exec(visit.href);
        return Boolean(match?.[1] && availableHrefs.has(`/docs/${match[1]}`));
      }
      if (visit.kind === "party") {
        return visit.href.startsWith("/maintain/vendors")
          ? availableHrefs.has("/maintain/vendors")
          : availableHrefs.has("/maintain/clients");
      }
      if (visit.kind === "item") return availableHrefs.has("/maintain/items");
      if (visit.kind === "receivable") return availableHrefs.has("/collections/receivables");
      if (visit.kind === "whatsapp") return availableHrefs.has("/whatsapp/inbox");
      return false;
    });
  }, [searching, visits, searchMode, availableHrefs]);

  const showAiHandoff = aiAllowed && cleanQuery.length >= 2 && !calcResult;
  const prioritizeAi = showAiHandoff && looksLikeAiQuestion(query, cleanQuery, effectiveScope);
  const isLiveOnlyScope =
    effectiveScope === "documents" ||
    effectiveScope === "parties" ||
    effectiveScope === "items" ||
    effectiveScope === "collections" ||
    effectiveScope === "companies" ||
    effectiveScope === "ai";
  const showScopePrompt = isLiveOnlyScope && cleanQuery.length < 2;

  const {
    visibleDocuments,
    visibleParties,
    visibleItems,
    visibleHsCodes,
    visibleReceivables,
    visibleChats,
    visibleCompanies,
  } = useMemo(
    () => ({
      visibleDocuments: effectiveScope === "all" || effectiveScope === "documents" ? live.documents : [],
      visibleParties: effectiveScope === "all" || effectiveScope === "parties" ? live.parties : [],
      visibleItems: effectiveScope === "all" || effectiveScope === "items" ? live.items : [],
      visibleHsCodes: effectiveScope === "all" || effectiveScope === "items" ? live.hsCodes : [],
      visibleReceivables: effectiveScope === "all" || effectiveScope === "collections" ? live.receivables : [],
      visibleChats: effectiveScope === "all" ? live.conversations : [],
      visibleCompanies: effectiveScope === "all" || effectiveScope === "companies" ? live.companies : [],
    }),
    [effectiveScope, live],
  );

  const totalLiveHits =
    visibleDocuments.length +
    visibleParties.length +
    visibleItems.length +
    visibleHsCodes.length +
    visibleReceivables.length +
    visibleChats.length +
    visibleCompanies.length;

  const totalLocalHits =
    rankedPages.length +
    rankedInsights.length +
    rankedCreate.length +
    rankedActions.length +
    smartIntents.length +
    (calcResult ? 1 : 0);

  const showLoadingSkeleton = searching && liveLoading && totalLiveHits === 0 && totalLocalHits === 0;
  const showEmpty =
    searching && !showScopePrompt && !liveLoading && totalLiveHits === 0 && totalLocalHits === 0 && !showAiHandoff;

  // Build synchronous metadata lookup for the currently highlighted row (for shortcuts & footer hints)
  // in exact DOM render order.
  const itemMetaMap = useMemo(() => {
    const map = new Map<string, ItemMeta>();

    if (calcResult) {
      map.set(`calc:${calcResult.expression}:${calcResult.copyValue}`, {
        kind: "calc",
        copyValue: calcResult.copyValue,
      });
    }

    if (prioritizeAi && showAiHandoff) {
      map.set(`ai:${cleanQuery}`, { kind: "ai" });
    }

    if (!searching && effectiveScope === "all") {
      for (const visit of filteredVisits) {
        const entry = entryByHref.get(visit.href);
        map.set(`recent:${visit.href}`, {
          kind: "page",
          href: visit.href,
          pinned: pinSet.has(visit.href),
          canPin: Boolean(entry && searchMode === "erp"),
        });
      }
      for (const entry of pinned) {
        map.set(`pin:${entry.href}`, {
          kind: "page",
          href: entry.href,
          pinned: true,
          canPin: searchMode === "erp",
        });
      }
      for (const item of contextualSuggestions) {
        if (item.kind === "entry") {
          map.set(`ctx:${item.entry.href}`, {
            kind: "page",
            href: item.entry.href,
            pinned: pinSet.has(item.entry.href),
            canPin: searchMode === "erp",
          });
        } else {
          map.set(`ctx-create:${item.def.id}`, { kind: "other" });
        }
      }
    }

    if (!searching && effectiveScope === "pages") {
      for (const entry of entries.slice(0, 16)) {
        map.set(`page:${entry.href}`, {
          kind: "page",
          href: entry.href,
          pinned: pinSet.has(entry.href),
          canPin: searchMode === "erp",
        });
      }
    }

    for (const intent of smartIntents) {
      map.set(intent.id, { kind: "other" });
    }
    for (const company of visibleCompanies) {
      map.set(`company:${company.id}`, { kind: "other" });
    }
    for (const doc of visibleDocuments) {
      map.set(`doc:${doc.id}`, { kind: "document", doc });
    }
    for (const party of visibleParties) {
      map.set(`party:${party.id}`, {
        kind: "party",
        copyValue: party.ntn || party.phone || party.email,
      });
    }
    for (const item of visibleItems) {
      map.set(`item:${item.id}`, {
        kind: "item",
        copyValue: item.hsCode || item.sku,
      });
    }
    for (const hs of visibleHsCodes) {
      map.set(`hs:${hs.hsCode}`, { kind: "hs", copyValue: hs.hsCode });
    }
    for (const rec of visibleReceivables) {
      map.set(`rec:${rec.id}`, { kind: "other" });
    }
    for (const chat of visibleChats) {
      map.set(`wa:${chat.id}`, { kind: "other" });
    }
    for (const entry of rankedPages) {
      map.set(`page:${entry.href}`, {
        kind: "page",
        href: entry.href,
        pinned: pinSet.has(entry.href),
        canPin: searchMode === "erp" && entryByHref.has(entry.href),
      });
    }
    for (const item of rankedInsights) {
      map.set(`insight:${item.id}`, { kind: "other" });
    }
    for (const def of rankedCreate) {
      map.set(`create:${def.id}`, { kind: "other" });
    }
    for (const action of rankedActions) {
      map.set(action.id, { kind: "other" });
    }

    if (!prioritizeAi && showAiHandoff) {
      map.set(`ai:${cleanQuery}`, { kind: "ai" });
    }

    return map;
  }, [
    calcResult,
    prioritizeAi,
    showAiHandoff,
    cleanQuery,
    searching,
    effectiveScope,
    filteredVisits,
    entryByHref,
    pinSet,
    searchMode,
    pinned,
    contextualSuggestions,
    visibleDocuments,
    visibleParties,
    visibleItems,
    visibleHsCodes,
    smartIntents,
    visibleReceivables,
    visibleChats,
    visibleCompanies,
    rankedCreate,
    rankedActions,
    rankedPages,
    rankedInsights,
    entries,
  ]);

  useEffect(() => {
    if (!open) return;
    if (itemMetaMap.size === 0) {
      if (selectedValue) setSelectedValue("");
      return;
    }
    if (!selectedValue || !itemMetaMap.has(selectedValue)) {
      const firstValue = itemMetaMap.keys().next().value ?? "";
      setSelectedValue(firstValue);
    }
  }, [open, selectedValue, itemMetaMap]);

  const selectedMeta = itemMetaMap.get(selectedValue);

  function selectScope(nextScope: CommandSearchScope) {
    if (prefixTriggered) {
      setQuery(cleanQuery);
    }
    setExplicitScope(nextScope);
  }

  function cycleScope(direction: 1 | -1) {
    const ids = scopeOptions.map((item) => item.id);
    const currentIndex = ids.indexOf(effectiveScope as typeof ids[number]);
    const base = currentIndex === -1 ? 0 : currentIndex;
    const nextIndex = (base + direction + ids.length) % ids.length;
    selectScope(ids[nextIndex]);
  }

  function handleInputKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    // IME-safe Enter handling for Urdu/Arabic script input.
    if (event.key === "Enter" && (event.nativeEvent.isComposing || event.keyCode === 229)) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }

    if (event.key === "Tab") {
      event.preventDefault();
      cycleScope(event.shiftKey ? -1 : 1);
      return;
    }

    if (event.key === "Backspace" && query === "" && explicitScope !== "all") {
      event.preventDefault();
      setExplicitScope("all");
      return;
    }

    if ((event.metaKey || event.ctrlKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === "l") {
      event.preventDefault();
      closePalette();
      void logout();
      return;
    }

    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "p") {
      if (event.shiftKey && selectedMeta?.kind === "page" && selectedMeta.canPin) {
        event.preventDefault();
        onTogglePin(selectedMeta.href);
        toast.success(selectedMeta.pinned ? t("sidebar.unpin") : t("sidebar.pin"));
        return;
      }
      if (!event.shiftKey && selectedMeta?.kind === "document" && selectedMeta.doc.canPrint) {
        event.preventDefault();
        navigateTo(selectedMeta.doc.printHref);
        return;
      }
    }

    if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === "c") {
      if (selectedMeta?.kind === "document") {
        event.preventDefault();
        void copyText(selectedMeta.doc.number, selectedMeta.doc.number);
      } else if (
        (selectedMeta?.kind === "party" ||
          selectedMeta?.kind === "item" ||
          selectedMeta?.kind === "hs" ||
          selectedMeta?.kind === "calc") &&
        selectedMeta.copyValue
      ) {
        event.preventDefault();
        void copyText(selectedMeta.copyValue, selectedMeta.copyValue);
      }
    }
  }

  function triggerAiHandoff() {
    if (!assistantChrome || !cleanQuery) return;
    const question = cleanQuery;
    recordQuery(question);
    closePalette();
    onDismissDrawer?.();
    assistantChrome.askQuestion(question);
  }

  const activeScopeOption = scopeOptions.find((opt) => opt.id === explicitScope);
  const effectiveScopeOption = scopeOptions.find((opt) => opt.id === effectiveScope);

  const aiHandoffSection = showAiHandoff ? (
    <CommandPrimitive.Group heading={t("cmdk.askAiGroup")} className={GROUP_CLASS}>
      <AskAiHandoffRow
        value={`ai:${cleanQuery}`}
        question={cleanQuery}
        onSelect={triggerAiHandoff}
      />
    </CommandPrimitive.Group>
  ) : null;

  return (
    <DialogPrimitive.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setQuery("");
          setExplicitScope("all");
          setSelectedValue("");
        }
        onOpenChange(next);
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className="erp-cmdk-backdrop fixed inset-0 z-50 transition-opacity duration-150" />
        <DialogPrimitive.Popup
          dir={localeToDir(locale)}
          initialFocus={inputRef}
          className="erp-cmdk-card fixed inset-x-3 top-3 z-50 flex max-h-[min(82dvh,640px)] flex-col overflow-hidden rounded-2xl outline-none sm:inset-x-auto sm:left-1/2 sm:top-[12vh] sm:w-[calc(100%-2rem)] sm:max-w-[660px] sm:-translate-x-1/2"
        >
          <DialogPrimitive.Title className="sr-only">{t("sidebar.searchLabel")}</DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">
            {t("sidebar.searchEmptyHint")}
          </DialogPrimitive.Description>

          <CommandPrimitive
            value={selectedValue}
            onValueChange={setSelectedValue}
            shouldFilter={false}
            vimBindings={false}
            loop
            className="flex min-h-0 flex-1 flex-col bg-transparent"
          >
            {/* Header input + scope pills */}
            <div className="border-b border-[var(--color-border-subtle)]/80 px-4 pt-3.5 pb-2.5">
              <div className="flex items-center gap-2.5 px-1">
                {liveLoading ? (
                  <Loader2 className="size-5 shrink-0 animate-spin text-[#2F5BE0] dark:text-[#8FB0FF]" aria-hidden />
                ) : (
                  <GeminiMark className="size-5 shrink-0" />
                )}

                {explicitScope !== "all" && activeScopeOption ? (
                  <button
                    type="button"
                    onClick={() => {
                      setExplicitScope("all");
                      inputRef.current?.focus();
                    }}
                    className="erp-cmdk-pill erp-cmdk-pill--active inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs"
                  >
                    <span>{activeScopeOption.label}</span>
                    <X className="size-3" aria-hidden />
                  </button>
                ) : null}

                <CommandPrimitive.Input
                  ref={inputRef}
                  dir="auto"
                  value={query}
                  onValueChange={setQuery}
                  onKeyDown={handleInputKeyDown}
                  placeholder={
                    searchMode === "platform"
                      ? t("sidebar.searchPlatformPlaceholder")
                      : t("sidebar.searchPlaceholder")
                  }
                  aria-label={t("sidebar.searchLabel")}
                  className={cn(
                    "min-w-0 flex-1 bg-transparent py-1.5 text-[15px] font-medium text-[var(--color-ink)] placeholder:font-normal placeholder:text-[var(--color-muted-on-field)] focus:outline-none",
                    locale === "ur-ar" && "font-['Noto_Naskh_Arabic']",
                  )}
                />

                {query ? (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery("");
                      inputRef.current?.focus();
                    }}
                    aria-label={t("cmdk.clearSearch")}
                    className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-[var(--color-muted-on-field)] transition-colors hover:bg-card/80 hover:text-[var(--color-ink)]"
                  >
                    <X className="size-4" aria-hidden />
                  </button>
                ) : null}

                <button
                  type="button"
                  onClick={closePalette}
                  aria-label={t("sidebar.hintClose")}
                  className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-[var(--color-muted-on-field)] transition-colors hover:bg-card/80 hover:text-[var(--color-ink)] sm:hidden"
                >
                  <X className="size-4" aria-hidden />
                </button>
              </div>

              {/* Frosted filter pill strip */}
              <div
                role="tablist"
                aria-label={t("cmdk.filterScopes")}
                className="scroll-x-hidden mt-2.5 flex items-center gap-1.5 overflow-x-auto pb-0.5"
              >
                {scopeOptions.map((option) => {
                  const active = effectiveScope === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => {
                        selectScope(option.id);
                        inputRef.current?.focus();
                      }}
                      className={cn(
                        "erp-cmdk-pill inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors",
                        active && "erp-cmdk-pill--active",
                      )}
                    >
                      <span>{option.label}</span>
                      {option.count !== undefined && option.count > 0 ? (
                        <span className="rounded-full bg-[var(--color-ink)]/10 px-1.5 text-[10px] font-bold tabular-nums">
                          {option.count}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Scrollable results */}
            <CommandPrimitive.List className="erp-cmdk-list min-h-0 flex-1 overflow-y-auto py-1.5">
              {calcResult ? (
                <CalculatorPreviewCard
                  calc={calcResult}
                  onCopy={(value, label) => void copyText(value, label)}
                />
              ) : null}

              {prioritizeAi ? aiHandoffSection : null}

              {/* Empty query state: recent queries, recent visits, pinned, contextual, create, workspace */}
              {!searching && effectiveScope === "all" ? (
                <>
                  {queries.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-1.5 px-3.5 pt-1 pb-2">
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--color-muted-on-field)]">
                        <Clock className="size-3" aria-hidden />
                        {t("cmdk.recentSearches")}
                      </span>
                      {queries.map((recentQuery) => (
                        <button
                          key={recentQuery}
                          type="button"
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => {
                            setQuery(recentQuery);
                            inputRef.current?.focus();
                          }}
                          className="erp-cmdk-pill rounded-full px-2.5 py-0.5 text-xs font-medium"
                        >
                          {recentQuery}
                        </button>
                      ))}
                    </div>
                  ) : null}

                  {filteredVisits.length > 0 ? (
                    <CommandPrimitive.Group
                      heading={
                        <>
                          <span>{t("cmdk.recent")}</span>
                          <button
                            type="button"
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={clearVisits}
                            className="text-[11px] font-medium text-[var(--color-muted-on-field)] hover:text-[var(--color-ink)]"
                          >
                            {t("cmdk.clearRecent")}
                          </button>
                        </>
                      }
                      className={GROUP_CLASS}
                    >
                      {filteredVisits.map((visit) => {
                        const navEntry = searchableEntryByHref.get(visit.href);
                        const Icon = navEntry?.icon ?? Clock;
                        const canPin = Boolean(entryByHref.has(visit.href) && searchMode === "erp");
                        return (
                          <NavEntryRow
                            key={`recent:${visit.href}`}
                            value={`recent:${visit.href}`}
                            entry={{
                              title: navEntry?.title ?? visit.title,
                              href: visit.href,
                              icon: Icon,
                              parent: navEntry?.parent ?? visit.subtitle ?? "",
                            }}
                            query=""
                            pinned={pinSet.has(visit.href)}
                            canPin={canPin}
                            onSelect={() =>
                              navigateTo(visit.href, {
                                title: navEntry?.title ?? visit.title,
                                subtitle: navEntry?.parent ?? visit.subtitle,
                                kind: visit.kind,
                              })
                            }
                            onTogglePin={() => onTogglePin(visit.href)}
                            onRemove={() => removeVisit(visit.href)}
                          />
                        );
                      })}
                    </CommandPrimitive.Group>
                  ) : null}

                  {pinned.length > 0 ? (
                    <CommandPrimitive.Group heading={t("sidebar.pinned")} className={GROUP_CLASS}>
                      {pinned.map((entry) => (
                        <NavEntryRow
                          key={`pin:${entry.href}`}
                          value={`pin:${entry.href}`}
                          entry={entry}
                          query=""
                          pinned
                          canPin={searchMode === "erp"}
                          onSelect={() =>
                            navigateTo(entry.href, {
                              title: entry.title,
                              subtitle: entry.parent || undefined,
                              kind: "page",
                            })
                          }
                          onTogglePin={() => onTogglePin(entry.href)}
                        />
                      ))}
                    </CommandPrimitive.Group>
                  ) : null}

                  {contextualSuggestions.length > 0 ? (
                    <CommandPrimitive.Group heading={t("cmdk.suggested")} className={GROUP_CLASS}>
                      {contextualSuggestions.map((item) =>
                        item.kind === "create" ? (
                          <SimpleActionRow
                            key={`ctx-create:${item.def.id}`}
                            value={`ctx-create:${item.def.id}`}
                            icon={item.def.icon}
                            title={t(item.def.labelKey)}
                            query=""
                            tone="indigo"
                            badge={t("sidebar.create")}
                            onSelect={() =>
                              navigateTo(item.def.href, {
                                title: t(item.def.labelKey),
                                kind: "page",
                              })
                            }
                          />
                        ) : (
                          <NavEntryRow
                            key={`ctx:${item.entry.href}`}
                            value={`ctx:${item.entry.href}`}
                            entry={item.entry}
                            query=""
                            pinned={pinSet.has(item.entry.href)}
                            canPin={searchMode === "erp"}
                            onSelect={() =>
                              navigateTo(item.entry.href, {
                                title: item.entry.title,
                                subtitle: item.entry.parent || undefined,
                                kind: "page",
                              })
                            }
                            onTogglePin={() => onTogglePin(item.entry.href)}
                          />
                        ),
                      )}
                    </CommandPrimitive.Group>
                  ) : null}
                </>
              ) : null}

              {/* When a non-all scope is selected with empty query, browse that scope's pages/actions */}
              {!searching && effectiveScope === "pages" ? (
                <CommandPrimitive.Group heading={t("sidebar.pages")} className={GROUP_CLASS}>
                  {entries.slice(0, 16).map((entry) => (
                    <NavEntryRow
                      key={`browse:${entry.href}`}
                      value={`page:${entry.href}`}
                      entry={entry}
                      query=""
                      pinned={pinSet.has(entry.href)}
                      canPin={searchMode === "erp"}
                      onSelect={() =>
                        navigateTo(entry.href, {
                          title: entry.title,
                          subtitle: entry.parent || undefined,
                          kind: "page",
                        })
                      }
                      onTogglePin={() => onTogglePin(entry.href)}
                    />
                  ))}
                </CommandPrimitive.Group>
              ) : null}

              {showScopePrompt ? (
                <div className="px-4 py-8 text-center">
                  <p className="text-sm font-medium text-[var(--color-ink)]">
                    {t("cmdk.typeToSearchScope", {
                      scope: effectiveScopeOption?.label ?? t("cmdk.askAiTitle"),
                    })}
                  </p>
                  <p className="mt-1 text-xs text-[var(--color-muted-on-field)]">
                    {t("cmdk.scopeSearchHint")}
                  </p>
                </div>
              ) : null}

              {/* Smart intent drill-downs */}
              {smartIntents.length > 0 ? (
                <CommandPrimitive.Group heading={t("cmdk.suggested")} className={GROUP_CLASS}>
                  {smartIntents.map((intent) => (
                    <SimpleActionRow
                      key={intent.id}
                      value={intent.id}
                      icon={intent.icon}
                      title={t(intent.labelKey)}
                      subtitle={t(intent.subtitleKey)}
                      query={cleanQuery}
                      tone={intent.tone}
                      onSelect={() =>
                        navigateTo(intent.href, {
                          title: t(intent.labelKey),
                          kind: "page",
                        })
                      }
                    />
                  ))}
                </CommandPrimitive.Group>
              ) : null}

              {/* Live Companies (Platform Console) */}
              {visibleCompanies.length > 0 ? (
                <CommandPrimitive.Group heading={t("cmdk.companies")} className={GROUP_CLASS}>
                  {visibleCompanies.map((company: CommandCompanyHit) => (
                    <CompanyHitRow
                      key={`company:${company.id}`}
                      value={`company:${company.id}`}
                      company={company}
                      query={cleanQuery}
                      onSelect={() =>
                        navigateTo(company.href, {
                          title: company.name,
                          subtitle: company.ntn || company.email,
                          kind: "company",
                        })
                      }
                    />
                  ))}
                </CommandPrimitive.Group>
              ) : null}

              {/* Live Documents */}
              {visibleDocuments.length > 0 ? (
                <CommandPrimitive.Group heading={t("cmdk.documents")} className={GROUP_CLASS}>
                  {visibleDocuments.map((doc) => (
                    <DocumentHitRow
                      key={`doc:${doc.id}`}
                      value={`doc:${doc.id}`}
                      doc={doc}
                      query={cleanQuery}
                      onSelect={() =>
                        navigateTo(doc.href, {
                          title: `${doc.number}${doc.partyName ? ` · ${doc.partyName}` : ""}`,
                          subtitle: doc.typeTitle,
                          kind: "document",
                        })
                      }
                      onPrint={() => navigateTo(doc.printHref)}
                      onCopyNumber={() => void copyText(doc.number, doc.number)}
                    />
                  ))}
                </CommandPrimitive.Group>
              ) : null}

              {/* Live Parties */}
              {visibleParties.length > 0 ? (
                <CommandPrimitive.Group heading={t("cmdk.parties")} className={GROUP_CLASS}>
                  {visibleParties.map((party: CommandPartyHit) => (
                    <PartyHitRow
                      key={`party:${party.id}`}
                      value={`party:${party.id}`}
                      party={party}
                      query={cleanQuery}
                      onSelect={() =>
                        navigateTo(party.href, {
                          title: party.name,
                          subtitle: party.ntn || party.phone,
                          kind: "party",
                        })
                      }
                      onCopyDetail={(val) => void copyText(val, val)}
                    />
                  ))}
                </CommandPrimitive.Group>
              ) : null}

              {/* Live Catalog Items */}
              {visibleItems.length > 0 ? (
                <CommandPrimitive.Group heading={t("cmdk.items")} className={GROUP_CLASS}>
                  {visibleItems.map((item: CommandItemHit) => (
                    <ItemHitRow
                      key={`item:${item.id}`}
                      value={`item:${item.id}`}
                      item={item}
                      query={cleanQuery}
                      onSelect={() =>
                        navigateTo(item.href, {
                          title: item.name,
                          subtitle: item.sku || item.hsCode,
                          kind: "item",
                        })
                      }
                      onCopyCode={(val) => void copyText(val, val)}
                    />
                  ))}
                </CommandPrimitive.Group>
              ) : null}

              {/* FBR HS Tariff Codes */}
              {visibleHsCodes.length > 0 ? (
                <CommandPrimitive.Group heading={t("cmdk.hsCodes")} className={GROUP_CLASS}>
                  {visibleHsCodes.map((hs: CommandHsHit) => (
                    <HsHitRow
                      key={`hs:${hs.hsCode}`}
                      value={`hs:${hs.hsCode}`}
                      hs={hs}
                      query={cleanQuery}
                      onCopy={() => void copyText(hs.hsCode, hs.hsCode)}
                    />
                  ))}
                </CommandPrimitive.Group>
              ) : null}

              {/* Collections Receivables */}
              {visibleReceivables.length > 0 ? (
                <CommandPrimitive.Group heading={t("cmdk.receivables")} className={GROUP_CLASS}>
                  {visibleReceivables.map((rec: CommandReceivableHit) => (
                    <ReceivableHitRow
                      key={`rec:${rec.id}`}
                      value={`rec:${rec.id}`}
                      receivable={rec}
                      query={cleanQuery}
                      onSelect={() =>
                        navigateTo(rec.href, {
                          title: rec.referenceNo,
                          subtitle: rec.partyName,
                          kind: "receivable",
                        })
                      }
                    />
                  ))}
                </CommandPrimitive.Group>
              ) : null}

              {/* WhatsApp Inbox Conversations */}
              {visibleChats.length > 0 ? (
                <CommandPrimitive.Group heading={t("cmdk.whatsappChats")} className={GROUP_CLASS}>
                  {visibleChats.map((chat: CommandWhatsAppHit) => (
                    <WhatsAppHitRow
                      key={`wa:${chat.id}`}
                      value={`wa:${chat.id}`}
                      chat={chat}
                      query={cleanQuery}
                      onSelect={() =>
                        navigateTo(chat.href, {
                          title: chat.name,
                          subtitle: chat.preview,
                          kind: "whatsapp",
                        })
                      }
                    />
                  ))}
                </CommandPrimitive.Group>
              ) : null}

              {/* Matching Pages */}
              {rankedPages.length > 0 ? (
                <CommandPrimitive.Group heading={t("sidebar.pages")} className={GROUP_CLASS}>
                  {rankedPages.map((entry) => (
                    <NavEntryRow
                      key={`page:${entry.href}`}
                      value={`page:${entry.href}`}
                      entry={entry}
                      query={cleanQuery}
                      pinned={pinSet.has(entry.href)}
                      canPin={searchMode === "erp" && entryByHref.has(entry.href)}
                      onSelect={() =>
                        navigateTo(entry.href, {
                          title: entry.title,
                          subtitle: entry.parent || undefined,
                          kind: "page",
                        })
                      }
                      onTogglePin={() => onTogglePin(entry.href)}
                    />
                  ))}
                </CommandPrimitive.Group>
              ) : null}

              {/* Insights Hub Deep Jumps */}
              {rankedInsights.length > 0 ? (
                <CommandPrimitive.Group heading={t("cmdk.insightsGroup")} className={GROUP_CLASS}>
                  {rankedInsights.map((item) => (
                    <InsightsJumpRow
                      key={`insight:${item.id}`}
                      value={`insight:${item.id}`}
                      item={item}
                      query={cleanQuery}
                      onSelect={() =>
                        navigateTo(item.href, {
                          title: item.title,
                          subtitle: item.subtitle,
                          kind: "page",
                        })
                      }
                    />
                  ))}
                </CommandPrimitive.Group>
              ) : null}

              {/* Create New Actions */}
              {rankedCreate.length > 0 ? (
                <CommandPrimitive.Group heading={t("sidebar.create")} className={GROUP_CLASS}>
                  {rankedCreate.map((def) => (
                    <SimpleActionRow
                      key={`create:${def.id}`}
                      value={`create:${def.id}`}
                      icon={def.icon}
                      title={t(def.labelKey)}
                      query={cleanQuery}
                      onSelect={() =>
                        navigateTo(def.href, {
                          title: t(def.labelKey),
                          kind: "page",
                        })
                      }
                    />
                  ))}
                </CommandPrimitive.Group>
              ) : null}

              {/* Workspace Quick Controls */}
              {rankedActions.length > 0 ? (
                <CommandPrimitive.Group heading={t("cmdk.workspaceActions")} className={GROUP_CLASS}>
                  {rankedActions.map((action) => (
                    <SimpleActionRow
                      key={action.id}
                      value={action.id}
                      icon={action.icon}
                      title={action.label}
                      subtitle={action.subtitle}
                      query={cleanQuery}
                      badge={action.badge}
                      onSelect={action.run}
                    />
                  ))}
                </CommandPrimitive.Group>
              ) : null}

              {!prioritizeAi ? aiHandoffSection : null}

              {/* Live loading shimmer */}
              {showLoadingSkeleton ? (
                <div className="space-y-1.5 px-3 py-2" aria-label={t("cmdk.searching")}>
                  {[0, 1, 2].map((idx) => (
                    <div
                      key={idx}
                      className="flex h-11 animate-pulse items-center gap-3 rounded-xl bg-white/45 px-2.5 dark:bg-white/[0.04]"
                    >
                      <span className="size-5 shrink-0 rounded-full bg-[var(--color-ink)]/8" />
                      <span className="h-3.5 w-2/5 rounded bg-[var(--color-ink)]/8" />
                      <span className="ms-auto h-3 w-16 rounded bg-[var(--color-ink)]/8" />
                    </div>
                  ))}
                </div>
              ) : null}

              {showEmpty ? (
                <div className="px-4 py-8 text-center">
                  <Search className="mx-auto size-5 text-[var(--color-muted-on-field)]" aria-hidden />
                  <p className="mt-2 text-sm font-semibold text-[var(--color-ink)]">
                    {t("sidebar.searchEmpty")}
                  </p>
                  <p className="mt-1 text-xs text-[var(--color-muted-on-field)]">
                    {t("sidebar.searchEmptyHint")}
                  </p>
                </div>
              ) : null}
            </CommandPrimitive.List>

            {/* Tinted contextual shortcut footer */}
            <div className="erp-cmdk-footer hidden items-center gap-3.5 px-5 py-3 text-xs text-[var(--color-muted-on-field)] sm:flex">
              <span className="inline-flex items-center gap-1 font-medium text-[var(--color-ink)]/80">
                <kbd className="rounded bg-[var(--color-ink)]/8 px-1.5 py-0.5 text-[11px] font-semibold">↵</kbd>
                {selectedMeta?.kind === "ai"
                  ? t("cmdk.askAiOpen")
                  : selectedMeta?.kind === "calc" || selectedMeta?.kind === "hs"
                    ? t("cmdk.copyValue")
                    : t("sidebar.hintOpen")}
              </span>

              {selectedMeta?.kind === "document" && selectedMeta.doc.canPrint ? (
                <span className="inline-flex items-center gap-1">
                  <kbd className="rounded bg-[var(--color-ink)]/8 px-1.5 py-0.5 text-[11px] font-semibold">
                    {modKey}P
                  </kbd>
                  {t("cmdk.print")}
                </span>
              ) : null}

              {selectedMeta?.kind === "page" && selectedMeta.canPin ? (
                <span className="inline-flex items-center gap-1">
                  <kbd className="rounded bg-[var(--color-ink)]/8 px-1.5 py-0.5 text-[11px] font-semibold">
                    {modKey}⇧P
                  </kbd>
                  {selectedMeta.pinned ? t("sidebar.unpin") : t("sidebar.pin")}
                </span>
              ) : null}

              {(selectedMeta?.kind === "document" ||
                ((selectedMeta?.kind === "party" ||
                  selectedMeta?.kind === "item" ||
                  selectedMeta?.kind === "hs" ||
                  selectedMeta?.kind === "calc") &&
                  Boolean(selectedMeta.copyValue))) ? (
                <span className="inline-flex items-center gap-1">
                  <kbd className="rounded bg-[var(--color-ink)]/8 px-1.5 py-0.5 text-[11px] font-semibold">
                    {modKey}⇧C
                  </kbd>
                  {t("cmdk.hintCopy")}
                </span>
              ) : null}

              <span className="inline-flex items-center gap-1">
                <kbd className="rounded bg-[var(--color-ink)]/8 px-1.5 py-0.5 text-[11px] font-semibold">
                  {modKey}L
                </kbd>
                {t("sidebar.signOut")}
              </span>

              <span className="ms-auto flex items-center gap-3">
                <span className="inline-flex items-center gap-1">
                  <kbd className="rounded bg-[var(--color-ink)]/8 px-1.5 py-0.5 text-[11px] font-semibold">Tab</kbd>
                  {t("cmdk.hintFilter")}
                </span>
                <span className="inline-flex items-center gap-1">
                  <kbd className="rounded bg-[var(--color-ink)]/8 px-1 py-0.5 text-[11px] font-semibold">↑</kbd>
                  <kbd className="rounded bg-[var(--color-ink)]/8 px-1 py-0.5 text-[11px] font-semibold">↓</kbd>
                  {t("sidebar.hintNavigate")}
                </span>
                <span className="inline-flex items-center gap-1">
                  <kbd className="rounded bg-[var(--color-ink)]/8 px-1.5 py-0.5 text-[11px] font-semibold">Esc</kbd>
                  {t("sidebar.hintClose")}
                </span>
              </span>
            </div>
          </CommandPrimitive>
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
