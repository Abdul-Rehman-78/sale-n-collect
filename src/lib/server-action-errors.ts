export function isNextRedirectError(error: unknown) {
  if (!error || typeof error !== "object") return false;
  const digest = (error as { digest?: string }).digest;
  return typeof digest === "string" && digest.startsWith("NEXT_REDIRECT");
}

export function getServerActionErrorMessage(error: unknown, fallback = "Something went wrong.") {
  if (isNextRedirectError(error)) return null;
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}
