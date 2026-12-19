export type UserTags = { department: string; roleTags: string[] };
export type UserTagsInput = { department?: unknown; roleTags?: unknown };

/** Descriptive metadata only. Never use these tags to resolve permissions. */
export function parseUserTags(input: UserTagsInput): { ok: true; tags: UserTags } | { ok: false; message: string } {
  if (input.department != null && typeof input.department !== "string") return { ok: false, message: "Enter a valid department." };
  const department = (input.department as string | undefined)?.trim() ?? "";
  if (department.length > 100) return { ok: false, message: "Keep the department under 100 characters." };
  if (input.roleTags != null && (!Array.isArray(input.roleTags) || input.roleTags.some((tag) => typeof tag !== "string"))) {
    return { ok: false, message: "Enter valid role tags." };
  }
  const seen = new Set<string>();
  const roleTags: string[] = [];
  for (const value of (input.roleTags ?? []) as string[]) {
    const tag = value.trim();
    if (!tag || seen.has(tag.toLocaleLowerCase())) continue;
    if (tag.length > 60) return { ok: false, message: "Keep each role tag under 60 characters." };
    seen.add(tag.toLocaleLowerCase());
    roleTags.push(tag);
  }
  if (roleTags.length > 10) return { ok: false, message: "Use at most 10 role tags." };
  return { ok: true, tags: { department, roleTags } };
}
