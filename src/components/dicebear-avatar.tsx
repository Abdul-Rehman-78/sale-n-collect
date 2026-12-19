"use client";

import { useState } from "react";
import { avatarStyleBackgroundColor, type AvatarStyleId } from "@/lib/avatar-styles";
import { avatarInitials, type AvatarChoice } from "@/lib/avatar-choice";
import { dicebearNotionistsUrl, userDicebearAvatarUrl } from "@/lib/dicebear";
import { cn } from "@/lib/utils";

type DicebearAvatarProps = {
  userId: string;
  avatarStyle: AvatarStyleId;
  size: number;
  className?: string;
  alt?: string;
  fallbackInitial?: string;
  /** Onboarding choice (generated face, uploaded image, or initials). Absent means the default face for the user. */
  choice?: AvatarChoice | null;
};

const DARK_BACKGROUND_STYLES: AvatarStyleId[] = ["forest", "ink", "plum", "ocean"];

export function DicebearAvatar({
  userId,
  avatarStyle,
  size,
  className,
  alt = "",
  fallbackInitial,
  choice,
}: DicebearAvatarProps) {
  const [failed, setFailed] = useState(false);

  if (choice) {
    const background = `#${avatarStyleBackgroundColor(avatarStyle)}`;
    if (choice.mode === "initials") {
      return (
        <div
          className={cn(
            "flex shrink-0 items-center justify-center rounded-full text-sm font-semibold",
            className,
          )}
          style={{
            width: size,
            height: size,
            backgroundColor: background,
            color: DARK_BACKGROUND_STYLES.includes(avatarStyle) ? "#FFFFFF" : "#1A1A1A",
          }}
          aria-hidden={!alt}
        >
          {avatarInitials(fallbackInitial ?? "") || "?"}
        </div>
      );
    }
    const src =
      choice.mode === "upload"
        ? choice.image
        : dicebearNotionistsUrl(choice.seed, { backgroundColor: avatarStyleBackgroundColor(avatarStyle) });
    return (
      <img
        src={src}
        width={size}
        height={size}
        alt={alt}
        className={cn("shrink-0 rounded-full object-cover", className)}
      />
    );
  }

  const initial = fallbackInitial?.charAt(0).toUpperCase() ?? "?";

  if (failed) {
    return (
      <div
        className={cn(
          "flex shrink-0 items-center justify-center rounded-full bg-muted text-sm font-semibold text-muted-foreground",
          className
        )}
        style={{ width: size, height: size }}
        aria-hidden={!alt}
      >
        {initial}
      </div>
    );
  }

  return (
    <img
      src={userDicebearAvatarUrl(userId, avatarStyle)}
      width={size}
      height={size}
      alt={alt}
      className={cn("shrink-0 rounded-full object-cover", className)}
      onError={() => setFailed(true)}
    />
  );
}
