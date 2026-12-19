"use client";

/**
 * Six-digit delivery confirmation for a company send route, on the superadmin screen.
 * Shown only while the route's delivery stage is waiting (the same rule as the organization
 * page). It reuses the shared delivery block and wrong-inbox panel. Every call names the
 * company tenant, so the code goes to that company's delivery inbox.
 */

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { deliveryConfirmAction, resendDeliveryCodeAction } from "@/actions/email-center/connections";
import { DeliveryConfirmation, type DeliveryFeedback } from "@/components/email-center/org/delivery-confirmation";
import {
  deliveryBlockMode,
  deliveryStageMessage,
  deliveryStageWaiting,
  inboxToPersist,
  newInboxProblem,
  wrongInboxChangeAllowed,
} from "@/components/email-center/org/delivery-flow";
import { useTr } from "@/components/email-center/org/org-primitives";
import {
  DELIVERY_CODE_PATTERN,
  cooldownRemaining,
  deliveryCodeAutoSubmits,
} from "@/components/email-center/org/view-model";
import { useLoadingRouter as useRouter } from "@/components/loading/loading-provider";
import type { ConnectionView } from "@/components/superadmin/email-center/view-types";

export type CompanyDeliveryCallResult = { ok: boolean; message?: string };

function normalize(value: unknown): CompanyDeliveryCallResult {
  const record = (value ?? {}) as { ok?: unknown; message?: unknown };
  return {
    ok: record.ok === true,
    message: typeof record.message === "string" ? record.message : undefined,
  };
}

/**
 * The delivery calls for one company. Each names the tenant, so the superadmin acts on
 * that company's route and its delivery inbox.
 */
export function companyDeliveryCalls(tenantId: string) {
  return {
    confirm: async (connectionKey: string, code: string): Promise<CompanyDeliveryCallResult> =>
      normalize(await deliveryConfirmAction({ tenantId, connectionKey, code })),
    resend: async (connectionKey: string, deliveryInboxEmail: string): Promise<CompanyDeliveryCallResult> =>
      normalize(await resendDeliveryCodeAction({ tenantId, connectionKey, deliveryInboxEmail })),
  };
}

/** Shows the company delivery block only for a send route whose delivery stage is waiting. */
export function companyDeliveryVisible(
  row: Pick<ConnectionView, "connectionKey" | "capabilities" | "health" | "diagnosticStages">,
): boolean {
  if (!row.capabilities.includes("send")) return false;
  return deliveryStageWaiting(row);
}

/** Seconds ticker for the resend cooldown. */
function useNow(intervalMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

type Props = {
  tenantId: string;
  row: ConnectionView;
  /** Code field only, with no instruction copy (platform routes). */
  compact?: boolean;
};

export function CompanyDeliveryBlock({ tenantId, row, compact = false }: Props) {
  const t = useTr();
  const router = useRouter();
  const savedInbox = row.deliveryInboxEmail;
  const connectionKey = row.connectionKey;

  const [inbox, setInbox] = useState(savedInbox);
  const [inboxEditing, setInboxEditing] = useState(false);
  const [inboxError, setInboxError] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string | null>(null);
  const [lastSentAt, setLastSentAt] = useState<number | null>(null);
  const [sending, setSending] = useState(false);
  const busyRef = useRef(false);
  const now = useNow(1000);

  // Waiting is decided by the parent (companyDeliveryVisible), so the block is always in a waiting state here.
  const mode = deliveryBlockMode({ waiting: true, savedInbox, inboxEditing });
  const cooldown = cooldownRemaining(lastSentAt, now);
  const calls = companyDeliveryCalls(tenantId);

  function requestInboxChange() {
    setCode("");
    setCodeError(null);
    setInboxError(null);
    setInbox(savedInbox);
    setInboxEditing(true);
  }

  function keepCurrentInbox() {
    setInboxEditing(false);
    setInbox(savedInbox);
    setInboxError(null);
  }

  /**
   * Sends a code. In enter and change modes the field is the target and is saved only when it
   * changed. In check mode the saved inbox is the target and nothing is saved.
   */
  async function sendCode() {
    if (busyRef.current) return;
    const editingInbox = mode === "enterInbox" || mode === "change";
    const target = editingInbox ? inbox.trim().toLowerCase() : savedInbox;
    if (editingInbox) {
      const problem = newInboxProblem(target, savedInbox);
      if (problem) {
        setInboxError(t(problem));
        return;
      }
    }
    setInboxError(null);
    setCodeError(null);
    setCode("");
    const persist = editingInbox ? inboxToPersist(target, savedInbox) : undefined;
    busyRef.current = true;
    setSending(true);
    try {
      const result = await calls.resend(connectionKey, persist ?? "");
      if (result.ok) {
        setLastSentAt(Date.now());
        setInboxEditing(false);
        toast.success(t("emailOrg.delivery.sent", { inbox: target || savedInbox }));
      } else {
        setCodeError(result.message ?? t("emailOrg.common.error"));
      }
      router.refresh({ feedback: "silent" });
    } finally {
      busyRef.current = false;
      setSending(false);
    }
  }

  async function confirmCode(value: string) {
    const typed = value.trim();
    if (!DELIVERY_CODE_PATTERN.test(typed)) {
      setCodeError(t("emailOrg.delivery.codeInvalid"));
      return;
    }
    setCodeError(null);
    const result = await calls.confirm(connectionKey, typed);
    if (result.ok) {
      setCode("");
      toast.success(t("emailOrg.route.verified"));
    } else {
      // A wrong code keeps its digits so the superadmin can correct one of them. Resend clears them.
      setCodeError(result.message ?? t("emailOrg.delivery.codeInvalid"));
    }
    router.refresh({ feedback: "silent" });
  }

  const stageMessage = deliveryStageMessage(row);
  const feedback: DeliveryFeedback | null = codeError
    ? { tone: "error", text: codeError }
    : stageMessage && !compact
      ? { tone: "info", text: stageMessage }
      : null;

  return (
    <DeliveryConfirmation
      readOnly={false}
      mode={mode}
      autoSubmit={deliveryCodeAutoSubmits(connectionKey)}
      changeAllowed={wrongInboxChangeAllowed(connectionKey)}
      savedInbox={savedInbox}
      inbox={inbox}
      inboxError={inboxError}
      onInboxChange={(value) => {
        setInboxError(null);
        setInbox(value);
      }}
      onRequestInboxChange={requestInboxChange}
      onKeepCurrentInbox={keepCurrentInbox}
      code={code}
      onCodeChange={setCode}
      onConfirmCode={confirmCode}
      onSendCode={sendCode}
      cooldown={cooldown}
      feedback={feedback}
      compact={compact}
      sending={sending}
    />
  );
}
