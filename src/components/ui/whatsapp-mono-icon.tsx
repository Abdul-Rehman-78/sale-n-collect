import { cn } from "@/lib/utils";

type WhatsAppMonoIconProps = {
  className?: string;
  /** Accepted for LucideIcon compatibility in nav renderers; ignored on masked span. */
  strokeWidth?: number | string;
};

export function WhatsAppMonoIcon({ className }: WhatsAppMonoIconProps) {
  return (
    <span
      aria-hidden
      className={cn("inline-block bg-current", className)}
      style={{
        mask: 'url("/branding/whatsapp-mono.svg") center / 130% no-repeat',
        WebkitMask: 'url("/branding/whatsapp-mono.svg") center / 130% no-repeat',
      }}
    />
  );
}
