"use client";

import { Button } from "@/components/ui/button";

type Props = {
  suggestions: string[];
  disabled?: boolean;
  onSelect: (text: string) => void;
};

export function InsightsAssistantSuggestions({ suggestions, disabled, onSelect }: Props) {
  if (!suggestions.length) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {suggestions.map((s) => (
        <Button
          key={s}
          type="button"
          variant="outline"
          size="sm"
          className="h-auto whitespace-normal bg-card text-left"
          disabled={disabled}
          onClick={() => onSelect(s)}
        >
          {s}
        </Button>
      ))}
    </div>
  );
}
