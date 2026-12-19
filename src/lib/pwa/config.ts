import "server-only";
import type { PwaConfig } from "@/lib/pwa/policy";

export function getPwaConfig(): PwaConfig {
  const production = process.env.NODE_ENV === "production";
  return {
    enabled: production && process.env.PWA_ENABLED !== "false",
    allowLocalhost: production && process.env.PWA_ALLOW_LOCALHOST === "true",
  };
}
