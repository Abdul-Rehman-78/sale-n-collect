"use client";

import { useState } from "react";
import { useLoadingRouter } from "@/components/loading/loading-provider";
import { AuthFloatingField } from "@/components/ui/sign-in-flo";
import { useAuthFlow } from "@/lib/i18n/use-auth-flow";

/** Accepts a full invitation URL, a path, or the bare token, and returns the in-app path to open. */
export function invitationPathFromInput(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  const match = value.match(/\/(accept-invitation|register)\/([A-Za-z0-9_-]{8,})/);
  if (match) return `/${match[1]}/${match[2]}`;
  if (/^[A-Za-z0-9_-]{16,}$/.test(value)) return `/accept-invitation/${value}`;
  return null;
}

export function GetAccessForm() {
  const router = useLoadingRouter();
  const { copy } = useAuthFlow();
  const [link, setLink] = useState("");
  const [error, setError] = useState<string | null>(null);

  return (
    <form
      noValidate
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        const path = invitationPathFromInput(link);
        if (!path) {
          setError(copy.access.linkInvalid);
          return;
        }
        router.push(path);
      }}
    >
      <AuthFloatingField
        id="invitation-link"
        name="invitation-link"
        label={copy.access.linkLabel}
        placeholder={copy.access.linkPlaceholder}
        dir="ltr"
        inputMode="url"
        enterKeyHint="go"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="none"
        spellCheck={false}
        value={link}
        invalid={Boolean(error)}
        error={error}
        errorId="invitation-link-error"
        onChange={(event) => {
          setLink(event.target.value);
          setError(null);
        }}
      />
      <button type="submit" className="auth-secondary-btn auth-secondary-btn-solid">
        {copy.access.continue}
      </button>
    </form>
  );
}
