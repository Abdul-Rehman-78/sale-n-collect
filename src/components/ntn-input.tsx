"use client";

import type { ComponentProps } from "react";
import { Input } from "@/components/ui/input";
import { formatNtnInputAsYouType, formatNtnOrCnicInputAsYouType } from "@/lib/format";

type NtnInputProps = Omit<ComponentProps<typeof Input>, "onChange" | "value" | "defaultValue"> & {
  value: string;
  onValueChange: (value: string) => void;
  /** When true, formats 13-digit CNIC after the 8-digit NTN length. */
  allowCnic?: boolean;
};

export function NtnInput({ value, onValueChange, allowCnic = false, inputMode = "numeric", ...props }: NtnInputProps) {
  const format = allowCnic ? formatNtnOrCnicInputAsYouType : formatNtnInputAsYouType;
  return (
    <Input
      {...props}
      inputMode={inputMode}
      value={value}
      onChange={(event) => onValueChange(format(event.target.value))}
    />
  );
}
