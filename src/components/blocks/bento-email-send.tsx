"use client";

import { Check, Mail, Paperclip } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export type BentoEmailRecipient = {
  id: string;
  name: string;
  meta: string;
};

export type BentoEmailSendProps = {
  title: string;
  toLabel: string;
  subjectLabel: string;
  subject: string;
  attachment: string;
  sendLabel: string;
  sendingLabel: string;
  sentLabel: string;
  recipients: BentoEmailRecipient[];
  ariaLabel: string;
  className?: string;
};

type Phase = "compose" | "sending" | "sent";

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

export function BentoEmailSend({
  title,
  toLabel,
  subjectLabel,
  subject,
  attachment,
  sendLabel,
  sendingLabel,
  sentLabel,
  recipients,
  ariaLabel,
  className,
}: BentoEmailSendProps) {
  const [phase, setPhase] = useState<Phase>("compose");
  const [activeRecipient, setActiveRecipient] = useState(0);
  const timersRef = useRef<number[]>([]);
  const recipientIds = recipients.map((r) => r.id).join("|");

  useEffect(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
    const list = recipients;
    if (list.length === 0) return;

    const schedule = (fn: () => void, ms: number) => {
      const id = window.setTimeout(fn, ms);
      timersRef.current.push(id);
    };

    if (prefersReducedMotion()) {
      setPhase("sent");
      setActiveRecipient(list.length - 1);
      return () => {
        timersRef.current.forEach((id) => window.clearTimeout(id));
      };
    }

    const run = () => {
      setPhase("compose");
      setActiveRecipient(0);

      schedule(() => setPhase("sending"), 800);
      schedule(() => {
        setPhase("sent");
        setActiveRecipient(0);
      }, 1650);
      list.slice(1).forEach((_, index) => {
        schedule(() => setActiveRecipient(index + 1), 1650 + (index + 1) * 450);
      });
      schedule(run, 1650 + list.length * 450 + 2000);
    };

    run();

    return () => {
      timersRef.current.forEach((id) => window.clearTimeout(id));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- animation keys on ids
  }, [recipientIds, recipients.length]);

  const recipient = recipients[activeRecipient] ?? recipients[0];
  const statusText =
    phase === "compose" ? sendLabel : phase === "sending" ? sendingLabel : sentLabel;

  return (
    <article
      data-animate="rise"
      className={cn(
        "bento-email marketing-card flex h-full min-h-0 flex-col overflow-hidden bg-[var(--m-white)]",
        className,
      )}
      aria-label={ariaLabel}
    >
      <header className="bento-email-header">
        <span className="bento-email-header-icon" aria-hidden>
          <Mail className="size-3.5" strokeWidth={1.75} />
        </span>
        <span className="bento-email-header-title">{title}</span>
        <span
          className={cn(
            "bento-email-status",
            phase === "sent" && "bento-email-status--sent",
          )}
        >
          {statusText}
        </span>
      </header>

      <div className="bento-email-body">
        <div
          className={cn(
            "bento-email-compose",
            phase !== "compose" && "bento-email-compose--dim",
          )}
        >
          <div className="bento-email-row">
            <span className="bento-email-k">{toLabel}</span>
            <span className="bento-email-v bento-email-v--truncate">{recipient?.name}</span>
          </div>
          <div className="bento-email-row">
            <span className="bento-email-k">{subjectLabel}</span>
            <span className="bento-email-v bento-email-v--truncate">{subject}</span>
          </div>
          <div className="bento-email-attachment">
            <Paperclip className="size-3 shrink-0" strokeWidth={1.75} aria-hidden />
            <span className="min-w-0 truncate">{attachment}</span>
          </div>
          <div
            className={cn(
              "bento-email-send-btn",
              phase === "sending" && "bento-email-send-btn--active",
              phase === "sent" && "bento-email-send-btn--done",
            )}
          >
            {phase === "sent" ? (
              <Check className="size-3" strokeWidth={2} aria-hidden />
            ) : (
              <Mail className="size-3" strokeWidth={1.75} aria-hidden />
            )}
            <span>{phase === "sent" ? sentLabel : sendLabel}</span>
          </div>
        </div>

        <div className="bento-email-delivery" aria-hidden>
          <div className="bento-email-track">
            <span
              className={cn(
                "bento-email-packet",
                phase === "sending" && "bento-email-packet--fly",
                phase === "sent" && "bento-email-packet--landed",
              )}
            >
              <Mail className="size-3.5" strokeWidth={1.75} />
            </span>
          </div>
          <ul className="bento-email-chips">
            {recipients.map((item, index) => {
              const delivered = phase === "sent" && index <= activeRecipient;
              return (
                <li
                  key={item.id}
                  className={cn(
                    "bento-email-chip",
                    delivered && "bento-email-chip--delivered",
                  )}
                >
                  <span className="bento-email-chip-avatar">
                    {delivered ? (
                      <Check className="size-3" strokeWidth={2} />
                    ) : (
                      item.name.charAt(0)
                    )}
                  </span>
                  <span className="bento-email-chip-name">{item.name.split(" ")[0]}</span>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </article>
  );
}
