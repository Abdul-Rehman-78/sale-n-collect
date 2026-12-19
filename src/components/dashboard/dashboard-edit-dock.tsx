"use client";

import { useEffect, useRef, useState } from "react";
import {
  Building2,
  Check,
  ChevronDown,
  LayoutGrid,
  Loader2,
  Plus,
  Redo2,
  RotateCcw,
  Sparkles,
  Undo2,
  User,
} from "lucide-react";
import { useI18n } from "@/components/language-provider";
import type { InsightsHubCapabilities } from "@/lib/analytics/insights-permissions";
import type { DashboardLayoutMeta, DashboardPresetId } from "@/lib/dashboard/types";
import { cn } from "@/lib/utils";
import { PresetSwitcher } from "./preset-switcher";

export function DashboardEditDock({
  activePresetId,
  customized,
  dirty,
  saving,
  canUndo,
  canRedo,
  layoutMeta,
  capabilities,
  onOpenGallery,
  onSelectPreset,
  onTidy,
  onUndo,
  onRedo,
  onResetToCompanyDefault,
  onCancel,
  onSavePersonal,
  onSaveCompanyDefault,
}: {
  activePresetId: DashboardPresetId | null;
  customized: boolean;
  dirty: boolean;
  saving: boolean;
  canUndo: boolean;
  canRedo: boolean;
  layoutMeta: DashboardLayoutMeta;
  capabilities: InsightsHubCapabilities;
  onOpenGallery: () => void;
  onSelectPreset: (presetId: DashboardPresetId) => void;
  onTidy: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onResetToCompanyDefault: () => void;
  onCancel: () => void;
  onSavePersonal: () => void;
  onSaveCompanyDefault: () => void;
}) {
  const { t } = useI18n();
  const [saveMenuOpen, setSaveMenuOpen] = useState(false);
  const saveMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!saveMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (!saveMenuRef.current?.contains(e.target as Node)) setSaveMenuOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSaveMenuOpen(false);
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [saveMenuOpen]);

  return (
    <section
      aria-label={t("dashboard.edit.dockAria")}
      className="dash-edit-dock sticky top-0 z-30 flex flex-wrap items-center justify-between gap-2 rounded-[18px] bg-[var(--color-canvas)]/75 px-3 py-2 backdrop-blur-md supports-[backdrop-filter]:bg-[var(--color-canvas)]/55 md:gap-2.5 md:rounded-[22px] md:px-4 md:py-2.5"
    >
      {/* Left: Add widget, presets, tidy, undo/redo */}
      <div className="flex w-full items-center justify-between gap-1.5 md:w-auto md:flex-wrap md:justify-start md:gap-2">
        <button
          type="button"
          onClick={onOpenGallery}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-[var(--color-forest)] px-3 text-xs font-semibold text-white transition-[opacity,transform] hover:opacity-95 active:scale-[0.96] md:px-3.5"
        >
          <Plus className="size-3.5 stroke-[2.4]" aria-hidden />
          <span>{t("dashboard.edit.addWidget")}</span>
        </button>

        <PresetSwitcher
          activePresetId={activePresetId}
          customized={customized}
          capabilities={capabilities}
          compact
          align="start"
          onSelectPreset={onSelectPreset}
        />

        <div className="hidden h-5 w-px bg-[var(--color-border-subtle)] md:block" aria-hidden />

        <button
          type="button"
          onClick={onTidy}
          title={t("dashboard.edit.tidyHint")}
          className="hidden h-9 items-center gap-1.5 rounded-full border border-[var(--color-border-subtle)] bg-card px-3 text-xs font-medium text-foreground transition-[background-color,transform] hover:bg-[var(--color-field)] active:scale-[0.96] md:inline-flex"
        >
          <LayoutGrid className="size-3.5 text-muted-foreground" aria-hidden />
          <span className="hidden sm:inline">{t("dashboard.edit.tidy")}</span>
        </button>

        <div className="hidden items-center rounded-full border border-[var(--color-border-subtle)] bg-card p-0.5 md:inline-flex">
          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            aria-label={t("dashboard.edit.undo")}
            title={t("dashboard.edit.undo")}
            className="flex size-8 items-center justify-center rounded-full text-foreground transition-[background-color,transform] hover:bg-[var(--color-field)] active:scale-[0.96] disabled:opacity-35"
          >
            <Undo2 className="size-3.5" aria-hidden />
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={onRedo}
            aria-label={t("dashboard.edit.redo")}
            title={t("dashboard.edit.redo")}
            className="flex size-8 items-center justify-center rounded-full text-foreground transition-[background-color,transform] hover:bg-[var(--color-field)] active:scale-[0.96] disabled:opacity-35"
          >
            <Redo2 className="size-3.5" aria-hidden />
          </button>
        </div>

        {layoutMeta.hasPersonalOverride ? (
          <button
            type="button"
            disabled={saving}
            onClick={onResetToCompanyDefault}
            className="hidden h-9 items-center gap-1.5 rounded-full border border-[var(--color-border-subtle)] bg-card px-3 text-xs font-medium text-muted-foreground transition-[background-color,color,transform] hover:bg-[var(--color-field)] hover:text-foreground active:scale-[0.96] disabled:opacity-50 md:inline-flex"
          >
            <RotateCcw className="size-3.5" aria-hidden />
            <span className="hidden xl:inline">
              {layoutMeta.hasCompanyDefault
                ? t("dashboard.edit.resetCompany")
                : t("dashboard.edit.resetDefault")}
            </span>
          </button>
        ) : null}
      </div>

      {/* Right: Hint + Cancel + Save / Admin Save Scope (mobile puts Undo/Redo/Reset on the left of row 2) */}
      <div className="flex w-full items-center justify-between gap-1.5 md:ms-auto md:w-auto md:flex-wrap md:justify-end md:gap-2">
        <div className="flex items-center gap-1.5 md:hidden">
          <div className="inline-flex items-center rounded-full border border-[var(--color-border-subtle)] bg-card p-0.5">
            <button
              type="button"
              disabled={!canUndo}
              onClick={onUndo}
              aria-label={t("dashboard.edit.undo")}
              title={t("dashboard.edit.undo")}
              className="flex size-8 items-center justify-center rounded-full text-foreground transition-[background-color,transform] active:scale-[0.96] disabled:opacity-35"
            >
              <Undo2 className="size-3.5" aria-hidden />
            </button>
            <button
              type="button"
              disabled={!canRedo}
              onClick={onRedo}
              aria-label={t("dashboard.edit.redo")}
              title={t("dashboard.edit.redo")}
              className="flex size-8 items-center justify-center rounded-full text-foreground transition-[background-color,transform] active:scale-[0.96] disabled:opacity-35"
            >
              <Redo2 className="size-3.5" aria-hidden />
            </button>
          </div>
          {layoutMeta.hasPersonalOverride ? (
            <button
              type="button"
              disabled={saving}
              onClick={onResetToCompanyDefault}
              aria-label={layoutMeta.hasCompanyDefault ? t("dashboard.edit.resetCompany") : t("dashboard.edit.resetDefault")}
              className="flex size-9 items-center justify-center rounded-full border border-[var(--color-border-subtle)] bg-card text-muted-foreground transition-transform active:scale-[0.96] disabled:opacity-50"
            >
              <RotateCcw className="size-3.5" aria-hidden />
            </button>
          ) : null}
        </div>

        <div className="flex items-center gap-1.5 md:gap-2">
          <span className="hidden items-center gap-1.5 text-[11.5px] text-muted-foreground 2xl:inline-flex">
            <Sparkles className="size-3 text-[var(--color-forest)] dark:text-[var(--color-lime)]" aria-hidden />
            <span>{t("dashboard.edit.dragHint")}</span>
          </span>

          <button
            type="button"
            disabled={saving}
            onClick={onCancel}
            className="inline-flex h-9 items-center rounded-full border border-[var(--color-border-subtle)] bg-card px-3 text-xs font-semibold text-foreground transition-[background-color,transform] hover:bg-[var(--color-field)] active:scale-[0.96] disabled:opacity-50 md:px-3.5"
          >
            {t("dashboard.edit.cancel")}
          </button>

        {layoutMeta.canSaveCompanyDefault ? (
          <div ref={saveMenuRef} className="relative inline-flex items-stretch">
            <button
              type="button"
              disabled={saving}
              onClick={onSavePersonal}
              className={cn(
                "inline-flex h-9 items-center gap-1.5 rounded-s-full bg-[var(--color-ink-solid)] ps-4 pe-3 text-xs font-semibold text-[var(--color-on-ink)] transition-[opacity,transform] hover:opacity-92 active:scale-[0.97] disabled:opacity-55"
              )}
            >
              {saving ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden />
              ) : (
                <Check className="size-3.5" aria-hidden />
              )}
              <span>{dirty ? t("dashboard.edit.saveForMe") : t("dashboard.edit.done")}</span>
            </button>
            <button
              type="button"
              disabled={saving}
              aria-expanded={saveMenuOpen}
              aria-haspopup="menu"
              aria-label={t("dashboard.edit.saveOptions")}
              onClick={() => setSaveMenuOpen((v) => !v)}
              className="flex h-9 items-center justify-center rounded-e-full border-s border-white/15 bg-[var(--color-ink-solid)] px-2.5 text-[var(--color-on-ink)] transition-[opacity,transform] hover:opacity-92 active:scale-[0.96] disabled:opacity-55"
            >
              <ChevronDown
                className={cn("size-3.5 transition-transform duration-150", saveMenuOpen && "rotate-180")}
                aria-hidden
              />
            </button>

            {saveMenuOpen ? (
              <div
                role="menu"
                className="absolute end-0 top-full z-50 mt-2 w-72 max-w-[calc(100vw-1.5rem)] rounded-[18px] border border-[var(--color-border-subtle)] bg-popover p-1.5 shadow-xl"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setSaveMenuOpen(false);
                    onSavePersonal();
                  }}
                  className="flex w-full items-start gap-2.5 rounded-[12px] p-2.5 text-start transition-colors hover:bg-[var(--color-field)]"
                >
                  <User className="mt-0.5 size-4 shrink-0 text-[var(--color-ink-2)]" aria-hidden />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-foreground">{t("dashboard.edit.saveForMe")}</p>
                    <p className="mt-0.5 text-[11px] leading-snug text-pretty text-muted-foreground">
                      {t("dashboard.edit.saveForMeHint")}
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setSaveMenuOpen(false);
                    onSaveCompanyDefault();
                  }}
                  className="flex w-full items-start gap-2.5 rounded-[12px] p-2.5 text-start transition-colors hover:bg-[var(--color-selection-tint)]"
                >
                  <Building2
                    className="mt-0.5 size-4 shrink-0 text-[var(--color-forest)] dark:text-[var(--color-lime)]"
                    aria-hidden
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-foreground">
                      {t("dashboard.edit.saveCompanyDefault")}
                    </p>
                    <p className="mt-0.5 text-[11px] leading-snug text-pretty text-muted-foreground">
                      {t("dashboard.edit.saveCompanyDefaultHint")}
                    </p>
                  </div>
                </button>
              </div>
            ) : null}
          </div>
        ) : (
          <button
            type="button"
            disabled={saving}
            onClick={onSavePersonal}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--color-ink-solid)] px-4 text-xs font-semibold text-[var(--color-on-ink)] transition-[opacity,transform] hover:opacity-92 active:scale-[0.96] disabled:opacity-55"
          >
            {saving ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
            ) : (
              <Check className="size-3.5" aria-hidden />
            )}
            <span>{dirty ? t("dashboard.edit.saveLayout") : t("dashboard.edit.done")}</span>
          </button>
        )}
        </div>
      </div>
    </section>
  );
}
