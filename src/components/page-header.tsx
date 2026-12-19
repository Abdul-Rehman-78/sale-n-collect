import { Badge } from "@/components/ui/badge";

const STATUS_TONE: Record<string, "success" | "danger" | "violet" | "neutral" | "default"> = {
  posted: "success",
  fiscalized: "success",
  OK: "success",
  active: "success",
  failed: "danger",
  cancelled: "danger",
  Low: "danger",
  draft: "neutral",
  pending: "neutral",
  queued: "neutral",
  sent: "neutral",
};

function sentenceStatus(status: string) {
  const text = status.replace(/_/g, " ").trim();
  if (!text) return status;
  return text.charAt(0).toUpperCase() + text.slice(1).toLowerCase();
}

export function StatusBadge({ status }: { status: string }) {
  const variant = STATUS_TONE[status] ?? "neutral";
  return <Badge variant={variant}>{sentenceStatus(status)}</Badge>;
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-col items-center gap-2 text-center sm:mb-6 sm:items-start sm:gap-4 sm:text-left md:flex-row md:justify-between">
      <div className="min-w-0 w-full sm:w-auto">
        <h1
          className="erp-title text-lg leading-snug text-[var(--color-ink)] [overflow-wrap:anywhere] sm:text-xl md:text-2xl"
          title={title}
        >
          {title}
        </h1>
        {description ? (
          <p className="mt-1 text-xs leading-snug text-[var(--color-ink-3)] [overflow-wrap:anywhere] sm:mt-1.5 sm:text-sm sm:leading-relaxed">
            {description}
          </p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex w-full shrink-0 flex-wrap justify-center gap-2 sm:w-auto sm:justify-start md:justify-end [&_form]:m-0">
          {actions}
        </div>
      ) : null}
    </div>
  );
}
