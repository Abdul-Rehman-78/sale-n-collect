import Image from "next/image";

import type { LlmProvider } from "@/components/superadmin/llm/llm-ui-config";
import { cn } from "@/lib/utils";

const LLM_PROVIDER_LOGOS: Partial<Record<LlmProvider, { src: string; alt: string }>> = {
  openai: { src: "/llm/openai-logo.svg", alt: "OpenAI" },
  groq: { src: "/llm/groq-icon.svg", alt: "Groq" },
  gemini: { src: "/llm/gemini-logo.svg", alt: "Gemini" },
  cloudflare_workers_ai: { src: "/llm/cloudflare-logo.svg", alt: "Cloudflare" },
  mistral: { src: "/llm/mistral-icon.png", alt: "Mistral AI" },
  cerebras: { src: "/llm/cerebras-icon.svg", alt: "Cerebras" },
  firecrawl: { src: "/llm/firecrawl-icon.svg", alt: "Firecrawl" },
};

const LOGO_SIZE = {
  sm: 20,
  md: 24,
} as const;

export function LlmProviderLogo({
  provider,
  size = "sm",
  className,
}: {
  provider: LlmProvider;
  size?: keyof typeof LOGO_SIZE;
  className?: string;
}) {
  const dimension = LOGO_SIZE[size];

  const logo = LLM_PROVIDER_LOGOS[provider];
  if (!logo) {
    return null;
  }

  return (
    <Image
      src={logo.src}
      alt={logo.alt}
      width={dimension}
      height={dimension}
      className={cn(
        "shrink-0 object-contain",
        size === "sm" ? "h-5 w-5" : "h-6 w-6",
        provider === "openai" && "dark:invert",
        className,
      )}
    />
  );
}

export function LlmProviderName({
  provider,
  children,
  className,
  logoSize,
}: {
  provider: LlmProvider;
  children: React.ReactNode;
  className?: string;
  logoSize?: keyof typeof LOGO_SIZE;
}) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <LlmProviderLogo provider={provider} size={logoSize} />
      <span>{children}</span>
    </span>
  );
}

export function LlmProviderPriorityLabel({
  provider,
  rank,
  children,
  className,
  logoSize,
}: {
  provider: LlmProvider;
  rank: number;
  children: React.ReactNode;
  className?: string;
  logoSize?: keyof typeof LOGO_SIZE;
}) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <span className="w-6 shrink-0 text-right tabular-nums">{rank}.</span>
      <LlmProviderLogo provider={provider} size={logoSize} />
      <span>{children}</span>
    </span>
  );
}
