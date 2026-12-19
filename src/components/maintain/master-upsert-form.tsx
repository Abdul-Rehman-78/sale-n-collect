"use client";

import { useState } from "react";
import { upsertMaster } from "@/actions/masters";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NtnInput } from "@/components/ntn-input";

type MasterField = {
  name: string;
  label: string;
  type?: string;
  inputMode?: "numeric" | "decimal" | "tel";
};

export function MasterUpsertForm({ entity, fields }: { entity: string; fields: MasterField[] }) {
  const [values, setValues] = useState<Record<string, string>>({});

  function fieldValue(name: string) {
    return values[name] ?? "";
  }

  function updateField(name: string, next: string) {
    setValues((current) => ({ ...current, [name]: next }));
  }

  return (
    <form action={upsertMaster.bind(null, entity)} className="rounded-xl border bg-white p-4 dark:bg-card">
      <input type="hidden" name="redirect" value={`/maintain/${entity}`} />
      <FieldGroup className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {fields.map((f) => (
          <Field key={f.name}>
            <FieldLabel htmlFor={f.name}>{f.label}</FieldLabel>
            {f.name === "ntn" ? (
              <NtnInput
                id={f.name}
                name={f.name}
                value={fieldValue(f.name)}
                onValueChange={(next) => updateField(f.name, next)}
                required={false}
              />
            ) : (
              <Input
                id={f.name}
                name={f.name}
                type={f.type || "text"}
                inputMode={f.inputMode}
                value={fieldValue(f.name)}
                onChange={(event) => updateField(f.name, event.target.value)}
                required={f.name === "name"}
              />
            )}
          </Field>
        ))}
      </FieldGroup>
      <Button type="submit" className="mt-4">
        Save
      </Button>
    </form>
  );
}
