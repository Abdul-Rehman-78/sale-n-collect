import { Check, Minus, TriangleAlert, X } from "lucide-react";

import { formatMs, type Tone } from "@/components/superadmin/llm/llm-health";
import { StatusChip, TONE_CLASS } from "@/components/superadmin/llm/llm-ui-bits";
import { LLM_CAPABILITY_LABELS } from "@/components/superadmin/llm/llm-ui-config";
import { Spinner } from "@/components/ui/spinner";
import { LLM_TEST_ERROR_META } from "@/lib/llm/config/llm-test-errors";
import type {
  LlmProbeKind,
  LlmTestProbe,
  LlmTestStage,
  LlmTestStageId,
  LlmTestStatus,
  LlmTestSuiteResult,
} from "@/lib/llm/config/llm-test-types";
import { cn } from "@/lib/utils";

const STAGE_TITLES: Record<LlmTestStageId, { title: string; running: string }> = {
  auth: { title: "Authenticate", running: "Checking the key with the provider" },
  models: { title: "Model access", running: "Confirming every saved model exists" },
  probes: { title: "Capability probes", running: "Sending one real request per model and payload type" },
  limits: { title: "Limits and headroom", running: "Reading rate limits and credits" },
};

const KIND_LABEL: Record<LlmProbeKind, string> = {
  text: "text",
  json: "JSON output",
  vision: "image input",
  audio: "audio clip",
  embedding: "embedding",
};

function statusTone(status: LlmTestStatus): Tone {
  return status === "pass" ? "ok" : status === "warn" ? "warn" : status === "fail" ? "bad" : "mute";
}

function statusLabel(status: LlmTestStatus): string {
  return status === "pass" ? "Passed" : status === "warn" ? "Check" : status === "fail" ? "Failed" : "Skipped";
}

function StatusIcon({ status }: { status: LlmTestStatus }) {
  const className = "size-4";
  if (status === "pass") return <Check className={className} aria-hidden />;
  if (status === "fail") return <X className={className} aria-hidden />;
  if (status === "warn") return <TriangleAlert className={className} aria-hidden />;
  return <Minus className={className} aria-hidden />;
}

function ProbeRow({ probe }: { probe: LlmTestProbe }) {
  const meta = probe.errorClass ? LLM_TEST_ERROR_META[probe.errorClass] : null;
  const capabilityNames = probe.capabilities.map((capability) => LLM_CAPABILITY_LABELS[capability]);
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl bg-[var(--color-field)]/60 px-3 py-2.5">
      <div className="min-w-0 flex-1 basis-56">
        <p className="break-all font-mono text-[13px] font-medium text-foreground">
          {probe.model} <span className="font-sans text-muted-foreground">· {KIND_LABEL[probe.kind]}</span>
        </p>
        <p className="text-xs text-muted-foreground">
          {probe.status === "fail" ? probe.detail : capabilityNames.join(", ")}
        </p>
      </div>
      <StatusChip tone={meta && probe.status === "fail" ? meta.tone === "mute" ? "bad" : meta.tone : statusTone(probe.status)}>
        {probe.status === "pass"
          ? `Passed · ${formatMs(probe.ms)}`
          : probe.status === "fail"
            ? `${meta?.label ?? "Failed"}${probe.httpStatus ? ` · ${probe.httpStatus}` : ""}`
            : statusLabel(probe.status)}
      </StatusChip>
    </li>
  );
}

function StageRow({
  stage,
  probes,
  state,
  isLast,
}: {
  stage: LlmTestStage;
  probes: LlmTestProbe[];
  state: "done" | "running" | "pending";
  isLast: boolean;
}) {
  const copy = STAGE_TITLES[stage.id];
  const tone: Tone = state === "running" ? "run" : state === "pending" ? "mute" : statusTone(stage.status);
  return (
    <li className="flex gap-3.5">
      <div className="flex w-9 shrink-0 flex-col items-center">
        <span className={cn("flex size-9 items-center justify-center rounded-full", TONE_CLASS[tone])}>
          {state === "running" ? (
            <Spinner className="size-4" aria-hidden />
          ) : state === "pending" ? (
            <span className="text-sm font-bold">{["auth", "models", "probes", "limits"].indexOf(stage.id) + 1}</span>
          ) : (
            <StatusIcon status={stage.status} />
          )}
        </span>
        {!isLast ? <span aria-hidden className="mt-1.5 w-0.5 flex-1 bg-[var(--color-border-subtle)]" /> : null}
      </div>
      <div className={cn("min-w-0 flex-1", !isLast && "pb-5")}>
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-semibold text-foreground">{copy.title}</p>
          <StatusChip tone={tone} dot={false}>
            {state === "running" ? "Running" : state === "pending" ? "Waiting" : statusLabel(stage.status)}
          </StatusChip>
          {state === "done" && stage.ms !== null ? (
            <span className="text-xs text-muted-foreground">{formatMs(stage.ms)}</span>
          ) : null}
        </div>
        <p className="mt-0.5 text-sm text-muted-foreground">
          {state === "done" ? stage.detail : copy.running}
        </p>
        {state === "done" && probes.length > 0 ? (
          <ul className="mt-2.5 space-y-1.5">
            {probes.map((probe) => (
              <ProbeRow key={probe.id} probe={probe} />
            ))}
          </ul>
        ) : null}
      </div>
    </li>
  );
}

function diagnosis(result: LlmTestSuiteResult): { tone: Tone; title: string; body: string } {
  const failed = result.probes.filter((probe) => probe.status === "fail");
  const authFailed = result.stages.find((stage) => stage.id === "auth" && stage.status === "fail");
  if (authFailed) {
    return {
      tone: "bad",
      title: "This key does not work",
      body: `${authFailed.detail}. Replace the key, then test again.`,
    };
  }
  if (result.summary === "pass") {
    const served = new Set(result.probes.flatMap((probe) => probe.capabilities)).size;
    return {
      tone: "ok",
      title: "All clear",
      body: served
        ? `This key answered real requests for ${served} ${served === 1 ? "capability" : "capabilities"}, using the models you saved.`
        : "The key is accepted by the provider.",
    };
  }
  const first = failed[0];
  const meta = first?.errorClass ? LLM_TEST_ERROR_META[first.errorClass] : null;
  const names = [...new Set(failed.flatMap((probe) => probe.capabilities))].map(
    (capability) => LLM_CAPABILITY_LABELS[capability],
  );
  const retry = first?.retryAfterSec ?? result.limits.retryAfterSec;
  return {
    tone: result.summary === "fail" ? "bad" : "warn",
    title: meta
      ? `${meta.label} on ${failed.length} of ${result.probes.length} probes`
      : `${failed.length} of ${result.probes.length} probes failed`,
    body: `${meta?.hint ?? "Open the failing probe for the provider message."}${
      retry !== undefined ? ` Retry in ${retry}s.` : ""
    }${names.length ? ` Affects: ${names.slice(0, 4).join(", ")}${names.length > 4 ? " and more" : ""}.` : ""}`,
  };
}

export function SuiteResultView({
  result,
  running,
}: {
  result: LlmTestSuiteResult | undefined;
  running: boolean;
}) {
  if (running) {
    const order: LlmTestStageId[] = ["auth", "models", "probes", "limits"];
    return (
      <ol className="mt-4" aria-live="polite" aria-busy="true">
        {order.map((id, index) => (
          <StageRow
            key={id}
            stage={{ id, status: "pass", ms: null, detail: "" }}
            probes={[]}
            state={index === 0 ? "running" : "pending"}
            isLast={index === order.length - 1}
          />
        ))}
        <li className="pl-12 text-sm text-muted-foreground">
          Probes run together, so this usually takes a few seconds.
        </li>
      </ol>
    );
  }

  if (!result) {
    return (
      <div className="mt-4 rounded-2xl border border-dashed border-[var(--color-border-subtle)] px-4 py-8 text-center">
        <p className="text-sm font-medium text-foreground">No test results for this key yet</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Run the suite to check the key, every saved model, and the limits.
        </p>
      </div>
    );
  }

  const dx = diagnosis(result);
  return (
    <div className="mt-4">
      <ol>
        {result.stages.map((stage, index) => (
          <StageRow
            key={stage.id}
            stage={stage}
            probes={stage.id === "probes" ? result.probes : []}
            state="done"
            isLast={index === result.stages.length - 1}
          />
        ))}
      </ol>
      <div className={cn("mt-4 rounded-2xl px-4 py-3.5", TONE_CLASS[dx.tone])} role="status">
        <p className="text-sm font-semibold">{dx.title}</p>
        <p className="mt-0.5 text-sm">{dx.body}</p>
      </div>
    </div>
  );
}
