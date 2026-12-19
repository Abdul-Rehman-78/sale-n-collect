"use client";

import { useId, useState } from "react";
import { Plus, X } from "lucide-react";
import { useI18n } from "@/components/language-provider";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import type { UserTags } from "@/lib/user-tags";

export function UserTagBadges({ department, roleTags, inline = false }: Partial<UserTags> & { inline?: boolean }) {
  if (!department && !roleTags?.length) return null;
  return <div className={`${inline ? "inline-flex" : "mt-1.5 flex"} min-w-0 flex-wrap items-center gap-1.5 text-xs`}>
    {department ? <span className="max-w-full break-words rounded-md bg-[var(--color-lavender-soft)] px-2 py-1 text-foreground">{department}</span> : null}
    {roleTags?.map((tag) => <span key={tag} className="max-w-full break-words rounded-md bg-muted px-2 py-1 text-muted-foreground">{tag}</span>)}
  </div>;
}

export function UserTagsFields({ value, onChange, disabled = false }: { value: UserTags; onChange: (tags: UserTags) => void; disabled?: boolean }) {
  const { t } = useI18n();
  const id = useId();
  const [tag, setTag] = useState("");
  function add() {
    const clean = tag.trim();
    if (!clean || value.roleTags.length >= 10) return;
    if (!value.roleTags.some((existing) => existing.toLocaleLowerCase() === clean.toLocaleLowerCase())) {
      onChange({ ...value, roleTags: [...value.roleTags, clean] });
    }
    setTag("");
  }
  return <div className="grid min-w-0 gap-3">
    <div className="grid gap-1.5">
      <label htmlFor={`${id}-department`} className="text-sm font-medium">{t("teamAccess.department")} <span className="font-normal text-muted-foreground">({t("teamAccess.optional")})</span></label>
      <Input id={`${id}-department`} dir="auto" maxLength={100} value={value.department} disabled={disabled} onChange={(event) => onChange({ ...value, department: event.target.value })} />
    </div>
    <div className="grid gap-1.5">
      <label htmlFor={`${id}-role`} className="text-sm font-medium">{t("teamAccess.roles")} <span className="font-normal text-muted-foreground">({t("teamAccess.optional")})</span></label>
      <div className="flex gap-2">
        <Input id={`${id}-role`} dir="auto" maxLength={60} value={tag} disabled={disabled || value.roleTags.length >= 10} onChange={(event) => setTag(event.target.value)} onBlur={add} onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === ",") { event.preventDefault(); add(); }
        }} />
        <Button type="button" variant="outline" className="min-h-11 min-w-11" aria-label={t("teamAccess.addRole")} disabled={disabled || !tag.trim() || value.roleTags.length >= 10} onClick={add}><Plus className="size-4" /></Button>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {value.roleTags.map((role) => <button key={role} type="button" disabled={disabled} aria-label={`${t("teamAccess.removeTag")}: ${role}`} className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-lg bg-muted px-2.5 text-sm" onClick={() => onChange({ ...value, roleTags: value.roleTags.filter((item) => item !== role) })}>
          <span className="min-w-0 break-words">{role}</span><X className="size-3.5 shrink-0" />
        </button>)}
      </div>
    </div>
  </div>;
}
