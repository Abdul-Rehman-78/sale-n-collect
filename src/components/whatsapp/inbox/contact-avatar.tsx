"use client";

import { useCallback, useState } from "react";
import { dicebearLineFaceUrl } from "@/lib/dicebear";
import { cn } from "@/lib/utils";

/** ERP forest (--color-forest), the ink for the Line Face strokes. */
export const CONTACT_AVATAR_INK = "274b3f";

/**
 * ERP colour tokens (src/app/globals.css, light theme) as hex, for DiceBear backgrounds.
 * The forest ink reads on all of them.
 */
export const CONTACT_AVATAR_BACKGROUNDS = [
  "d9edbf", // --color-lime
  "dcd2fb", // --color-violet-soft
  "b9d4f2", // --color-blue
  "e2a6ee", // --color-lilac
  "b7a4f4", // --color-violet
] as const;

function hashSeed(seed: string) {
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** Background token for a contact. One contact always gets the same palette colour. */
export function contactAvatarBackground(seed: string): string {
  return CONTACT_AVATAR_BACKGROUNDS[hashSeed(seed) % CONTACT_AVATAR_BACKGROUNDS.length]!;
}

/** DiceBear Line Face avatar for a contact, on an ERP design-token background, drawn in ERP forest. */
export function contactAvatarUrl(seed: string): string {
  return dicebearLineFaceUrl(seed, { backgroundColor: contactAvatarBackground(seed), inkColor: CONTACT_AVATAR_INK });
}

/** Up to two initials from the name. A phone number or symbol-only label has none. */
export function contactInitials(label: string): string {
  const words = label.trim().split(/\s+/).map((word) => word.replace(/^[^\p{L}]+/u, "")).filter(Boolean);
  if (!words.length) return "";
  const letters = words.length === 1 ? Array.from(words[0]!).slice(0, 1) : words.slice(0, 2).map((word) => Array.from(word)[0] ?? "");
  return letters.join("").toLocaleUpperCase();
}

export function WhatsAppContactAvatar({
  seed,
  label,
  size,
  className,
  lazy = false,
  fade = false,
}: {
  seed: string;
  label: string;
  size: number;
  className?: string;
  /** Defers the image until it is near the viewport. Use it where many avatars mount at once (the board). */
  lazy?: boolean;
  /** Paints the avatar's palette colour first and fades the image in, so list rows do not pop in. */
  fade?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  // A cached image can finish before React attaches onLoad, so check it as the element mounts.
  const imgRef = useCallback((node: HTMLImageElement | null) => {
    if (node?.complete && node.naturalWidth > 0) setLoaded(true);
  }, []);
  const text = contactInitials(label);

  if (failed) {
    return (
      <span
        className={cn("inline-flex shrink-0 items-center justify-center rounded-full bg-muted font-semibold tracking-wide text-muted-foreground", className)}
        style={{ width: size, height: size, fontSize: Math.max(10, Math.round(size * 0.38)) }}
        aria-hidden="true"
      >
        {text}
      </span>
    );
  }

  return (
    <img
      src={contactAvatarUrl(seed)}
      width={size}
      height={size}
      alt=""
      aria-hidden="true"
      ref={fade ? imgRef : undefined}
      loading={lazy ? "lazy" : undefined}
      decoding={lazy ? "async" : undefined}
      fetchPriority={lazy ? "low" : undefined}
      className={cn(
        "shrink-0 rounded-full object-cover",
        fade ? "transition-opacity duration-200 motion-reduce:transition-none" : "bg-card",
        fade && !loaded && "opacity-0",
        className,
      )}
      style={fade ? { backgroundColor: `#${contactAvatarBackground(seed)}` } : undefined}
      onLoad={fade ? () => setLoaded(true) : undefined}
      onError={() => setFailed(true)}
    />
  );
}
