"use client";

import { useState, useTransition } from "react";
import { ArrowUpRight, Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { openCompanyErp } from "@/actions/platform";
import {
  useGlobalLoading,
  useLoadingRouter as useRouter,
} from "@/components/loading/loading-provider";
import { PlatformStatusLabel } from "@/components/platform/platform-table";
import { CompanyDetailNav } from "@/components/superadmin/company-detail-nav";
import { Button } from "@/components/ui/button";
import type { CompanyTabId } from "@/lib/superadmin-nav";
import { cn } from "@/lib/utils";

function initialsOf(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  const first = words[0]![0] ?? "";
  const second = words.length > 1 ? (words[1]![0] ?? "") : (words[0]![1] ?? "");
  return `${first}${second}`.toUpperCase();
}

export function CompanyDetailHero({
  tenantId,
  companyName,
  active,
  ntn,
  province,
  activeTab,
  onSelectTab,
}: {
  tenantId: string;
  companyName: string;
  active: boolean;
  ntn: string;
  province: string;
  activeTab: CompanyTabId;
  onSelectTab?: (tab: CompanyTabId) => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [copied, setCopied] = useState(false);
  const [logoReady, setLogoReady] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);
  useGlobalLoading(pending, "loading.openingCompany");

  function onOpenErp() {
    start(async () => {
      const result = await openCompanyErp(tenantId);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      router.push("/");
    });
  }

  async function copyTenantId() {
    try {
      await navigator.clipboard.writeText(tenantId);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      toast.error("Could not copy the tenant ID.");
    }
  }

  const meta = [ntn.trim() ? `NTN ${ntn.trim()}` : null, province.trim() || null].filter(
    (part): part is string => Boolean(part),
  );

  return (
    <section className="flex min-w-0 flex-col gap-5 rounded-[var(--radius-card)] bg-card px-5 pt-5 sm:px-7 sm:pt-7">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-4">
        <div
          aria-hidden={logoFailed ? true : undefined}
          className="relative flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-[18px] bg-[var(--color-violet-soft)] text-xl font-bold tracking-tight text-[var(--color-violet-deep)] sm:size-[76px] sm:rounded-[22px] sm:text-[28px]"
        >
          <span aria-hidden>{initialsOf(companyName)}</span>
          {logoFailed ? null : (
            // eslint-disable-next-line @next/next/no-img-element -- auth-gated API route serving a stored data URL
            <img
              src={`/api/superadmin/companies/${encodeURIComponent(tenantId)}/logo`}
              alt={`${companyName} logo`}
              onLoad={() => setLogoReady(true)}
              onError={() => setLogoFailed(true)}
              className={cn(
                "absolute inset-0 size-full bg-white object-contain p-1.5 transition-opacity duration-200 sm:p-2",
                logoReady ? "opacity-100" : "opacity-0",
              )}
            />
          )}
        </div>

        <div className="flex min-w-0 flex-[1_1_16rem] flex-col gap-2">
          <h1 className="text-balance text-xl font-bold leading-tight tracking-tight sm:text-[30px]">
            {companyName}
          </h1>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
            <PlatformStatusLabel
              label={active ? "Active" : "Sign-in off"}
              variant={active ? "success" : "danger"}
            />
            {meta.map((part) => (
              <span key={part} className="flex items-center gap-2 text-[13px] text-muted-foreground">
                <span aria-hidden>·</span>
                {part}
              </span>
            ))}
          </div>
        </div>

        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <div className="flex min-h-10 min-w-0 items-center gap-2 rounded-xl bg-[var(--color-field)] py-1 pl-3 pr-1 text-xs text-muted-foreground max-sm:hidden">
            <span className="truncate font-mono font-medium" title={tenantId}>
              {tenantId}
            </span>
            <button
              type="button"
              onClick={copyTenantId}
              aria-label="Copy tenant ID"
              className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-[9px] bg-card text-foreground transition-transform hover:bg-card/80 active:scale-[0.94]"
            >
              {copied ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
            </button>
          </div>
          <Button
            type="button"
            disabled={pending}
            onClick={onOpenErp}
            className="min-h-11 w-full gap-2 bg-[var(--color-forest)] px-5 text-sm font-semibold text-[var(--color-on-forest)] transition-transform hover:bg-[var(--color-forest)]/90 active:scale-[0.96] sm:w-auto"
          >
            Open ERP
            <ArrowUpRight className="size-4" aria-hidden />
          </Button>
        </div>
      </div>

      <CompanyDetailNav tenantId={tenantId} activeTab={activeTab} onSelectTab={onSelectTab} />
    </section>
  );
}
