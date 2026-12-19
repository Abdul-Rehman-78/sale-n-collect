"use client";

import { cn } from "@/lib/utils";

export type MarketingFeatureCardProps = {
  eyebrow: string;
  title: string;
  lead: string;
  points: string[];
  tone?: "white" | "lavender" | "lime";
  className?: string;
};

const TONE_CLASS = {
  white: "bg-[var(--m-white)]",
  lavender: "bg-[var(--m-lavender)]",
  lime: "bg-[var(--m-lime)]",
} as const;

export function MarketingFeatureCard({
  eyebrow,
  title,
  lead,
  points,
  tone = "white",
  className,
}: MarketingFeatureCardProps) {
  return (
    <article
      data-animate="rise"
      className={cn(
        "marketing-card marketing-feature-card flex h-full w-full min-h-0 max-w-none flex-col overflow-hidden",
        TONE_CLASS[tone],
        className,
      )}
    >
      <div className="marketing-feature-card-intro">
        <p className="marketing-feature-eyebrow">{eyebrow}</p>
        <h3 className="marketing-feature-title">{title}</h3>
      </div>
      <p className="marketing-feature-lead">{lead}</p>
      <ul className="marketing-feature-list">
        {points.map((point) => (
          <li key={point} className="marketing-feature-list-item">
            {point}
          </li>
        ))}
      </ul>
    </article>
  );
}
