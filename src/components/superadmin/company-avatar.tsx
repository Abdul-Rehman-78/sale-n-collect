"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

const COMPANY_AVATARS = [
  "bg-[#E4DDFB] text-[#2F2370] dark:bg-[#3a3160] dark:text-[#e4ddfb]",
  "bg-[#DCEFE3] text-[#1E4D3B] dark:bg-[#24402f] dark:text-[#dcefe3]",
  "bg-[#F6E8C8] text-[#6B4600] dark:bg-[#4a3b1a] dark:text-[#f6e8c8]",
  "bg-[#DDE9F8] text-[#1D4E89] dark:bg-[#243a56] dark:text-[#dde9f8]",
  "bg-[#F8DDE3] text-[#8A1F3A] dark:bg-[#4d2630] dark:text-[#f8dde3]",
];

function companyInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

/**
 * Reuse the Companies table identity, preserving its index across filtering.
 * When `logoTenantId` is set, the company's uploaded logo (the same one shown in the
 * superadmin company header) covers the initials. Initials stay underneath as the fallback.
 */
export function CompanyAvatar({
  index,
  name,
  logoTenantId,
  className,
}: {
  index: number;
  name: string;
  logoTenantId?: string | null;
  className?: string;
}) {
  const [logoReady, setLogoReady] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);
  const showLogo = Boolean(logoTenantId) && !logoFailed;

  return (
    <span
      aria-hidden
      className={cn(
        "relative flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-[14px] text-[15px] font-bold",
        COMPANY_AVATARS[Math.max(0, index) % COMPANY_AVATARS.length],
        className,
      )}
    >
      <span>{companyInitials(name)}</span>
      {showLogo ? (
        // eslint-disable-next-line @next/next/no-img-element -- auth-gated API route serving a stored data URL
        <img
          src={`/api/superadmin/companies/${encodeURIComponent(logoTenantId!)}/logo`}
          alt=""
          loading="lazy"
          onLoad={() => setLogoReady(true)}
          onError={() => setLogoFailed(true)}
          className={cn(
            "absolute inset-0 size-full bg-white object-contain p-1 transition-opacity duration-200",
            logoReady ? "opacity-100" : "opacity-0",
          )}
        />
      ) : null}
    </span>
  );
}
