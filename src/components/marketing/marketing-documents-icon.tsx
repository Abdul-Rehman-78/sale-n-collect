import { cn } from "@/lib/utils";

export function MarketingDocumentsIcon({
  className,
  size = 96,
}: {
  className?: string;
  size?: number;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 96 96"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden
      className={cn("shrink-0 text-[var(--m-forest)]", className)}
    >
      <rect x="18" y="14" width="44" height="56" rx="6" fill="var(--m-lime)" stroke="currentColor" strokeWidth="2" />
      <rect x="30" y="22" width="44" height="56" rx="6" fill="var(--m-white)" stroke="currentColor" strokeWidth="2" />
      <rect x="42" y="30" width="44" height="56" rx="6" fill="var(--m-soft)" stroke="currentColor" strokeWidth="2" />
      <path d="M52 46h24M52 54h20M52 62h16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
