import { cn } from "@/lib/utils";

export function MiniBars({
  data,
  className,
  height = 56,
}: {
  data: { value: number }[];
  className?: string;
  height?: number;
}) {
  const max = Math.max(...data.map((point) => point.value), 1);

  return (
    <div className={cn("flex items-end gap-1.5", className)} style={{ height }} aria-hidden>
      {data.map((point, index) => {
        const bar = Math.max(4, Math.round((point.value / max) * height));
        return (
          <span key={index} className="flex min-w-0 flex-1 items-end" style={{ height }}>
            <span
              className="block w-full bg-[var(--color-ink)] dark:bg-[var(--color-ink-solid)]"
              style={{ height: bar, borderRadius: "7px 7px 3px 3px" }}
            />
          </span>
        );
      })}
    </div>
  );
}
