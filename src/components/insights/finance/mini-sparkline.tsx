"use client";

type Props = { values: number[]; className?: string; highlightIndex?: number };

export function MiniSparkline({ values, className, highlightIndex }: Props) {
  const max = Math.max(...values, 1);
  const w = 80;
  const h = 28;
  const points = values
    .map((v, i) => {
      const x = (i / Math.max(values.length - 1, 1)) * w;
      const y = h - (v / max) * h;
      return `${x},${y}`;
    })
    .join(" ");

  return (
    <svg
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      className={className}
      aria-hidden
      role="presentation"
    >
      <polyline
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
        strokeLinecap="round"
        opacity={0.85}
        points={points}
      />
      {highlightIndex != null && values[highlightIndex] != null ? (
        <circle
          cx={(highlightIndex / Math.max(values.length - 1, 1)) * w}
          cy={h - (values[highlightIndex] / max) * h}
          r={2.5}
          fill="currentColor"
        />
      ) : null}
    </svg>
  );
}
