import Image from "next/image";
import { cn } from "@/lib/utils";

export function JadeedXBrandIcon({ className }: { className?: string }) {
  return (
    <Image
      src="/branding/jadeedx-erp-logo.svg"
      alt=""
      aria-hidden="true"
      width={64}
      height={64}
      className={cn("size-10 shrink-0 rounded-xl object-contain", className)}
      unoptimized
    />
  );
}
