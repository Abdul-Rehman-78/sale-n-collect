"use client";

import { GradientOrb } from "@/components/ui/gradient-orb";
import { cn } from "@/lib/utils";

export function AssistantMark({ state = "ready", className, animated = true }: {
  state?: "ready" | "checking" | "listening";
  className?: string;
  animated?: boolean;
}) {
  return <GradientOrb animated={animated} className={cn("jadeedx-assistant-mark", `is-${state}`, className)}
    config={{ rotationSpeed: state === "checking" ? 0.85 : state === "listening" ? 0.55 : 0.3 }} />;
}
