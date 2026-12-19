"use client";

import { useEffect, type CSSProperties } from "react";
import { useSearchParams } from "next/navigation";
import { AppHeaderSlot, AppHeaderTitleSlot } from "@/components/app-header-slot";
import { useI18n } from "@/components/language-provider";
import { useSetMobileHeaderActions } from "@/components/mobile-header-actions";
import { cn } from "@/lib/utils";

type InboxChannel = "email" | "whatsapp";

function Bone({ className, style }: { className?: string; style?: CSSProperties }) {
  return (
    <div className={cn("shrink-0 overflow-hidden rounded-lg", className)} style={style}>
      <div className="erp-ld-bone size-full dark:after:opacity-10" style={{ borderRadius: "inherit" }} />
    </div>
  );
}

function HeaderActions({ channel, mobile = false }: { channel: InboxChannel; mobile?: boolean }) {
  if (channel === "whatsapp" && !mobile) {
    // Refresh, Delivery history and New conversation, as in the live WhatsApp inbox header.
    return (
      <div aria-hidden className="flex min-w-0 items-center gap-2">
        <Bone className="size-10 rounded-full" />
        <Bone className="h-10 w-10 rounded-xl xl:w-44" />
        <Bone className="h-10 w-10 rounded-xl xl:w-36" />
      </div>
    );
  }
  return (
    <div aria-hidden className="flex min-w-0 items-center gap-2">
      {channel === "email" && !mobile && (
        <>
          <Bone className="h-10 w-44 rounded-full sm:w-56" />
          <Bone className="h-10 w-36 rounded-full sm:w-44" />
        </>
      )}
      <Bone className="size-10 rounded-xl" />
      <Bone className={cn("h-10 w-10 rounded-xl", !mobile && (channel === "email" ? "xl:w-28" : "xl:w-40"))} />
    </div>
  );
}

/** Keep loading actions in the shell's existing slots, without adding a second page header. */
function InboxSkeletonHeader({ channel, selection }: { channel: InboxChannel; selection: string | null }) {
  const setMobileActions = useSetMobileHeaderActions();
  useEffect(() => {
    setMobileActions?.(<HeaderActions channel={channel} mobile />);
    return () => setMobileActions?.(null);
  }, [channel, setMobileActions]);
  useEffect(() => {
    const event = channel === "email" ? "email-inbox:thread" : "whatsapp-inbox:chat";
    window.dispatchEvent(new CustomEvent(event, {
      detail: channel === "email" ? { open: Boolean(selection) } : { conversationId: selection, atLatest: true },
    }));
    return () => {
      window.dispatchEvent(new CustomEvent(event, {
        detail: channel === "email" ? { open: false } : { conversationId: null, atLatest: true },
      }));
    };
  }, [channel, selection]);
  return (
    <>
      <AppHeaderSlot><HeaderActions channel={channel} /></AppHeaderSlot>
      {channel === "whatsapp" && (
        <AppHeaderTitleSlot>
          <div aria-hidden className="flex items-center gap-2">
            <Bone className="h-6 w-28 rounded-full xl:w-48" />
            <Bone className="h-6 w-20 rounded-full" />
          </div>
        </AppHeaderTitleSlot>
      )}
    </>
  );
}

function SearchAndFilters({ channel }: { channel: InboxChannel }) {
  return (
    <div aria-hidden className={channel === "email" ? "mail-list-title" : "space-y-3 border-b p-4"}>
      <div className="flex h-11 shrink-0 items-center gap-2 rounded-full border bg-background px-3">
        <Bone className="size-4 rounded-full" />
        <Bone className="h-3 w-40 max-w-[70%]" />
      </div>
      <div className="flex min-w-0 items-stretch gap-2">
        <div className={cn("grid min-w-0 flex-1 gap-1 rounded-full bg-muted p-1", channel === "email" ? "h-11 grid-cols-3 max-md:h-12" : "h-11 grid-cols-2")}>
          {(channel === "email" ? [0, 1, 2] : [0, 1]).map((index) => (
            <div key={index} className={cn("flex min-w-0 items-center justify-center gap-1 rounded-full px-1", index === 0 && "bg-card shadow-sm")}>
              <Bone className={cn("h-2.5 max-w-full", index === 0 ? "w-6" : "w-14")} />
              {channel === "email" && index === 1 && <Bone className="size-4 rounded-full" />}
            </div>
          ))}
        </div>
        {channel === "whatsapp" && <Bone className="size-11 rounded-full" />}
      </div>
    </div>
  );
}

/** Same avatar, row height, date and preview placement as the real conversation rows. */
export function InboxListSkeleton({ channel = "whatsapp", label }: { channel?: InboxChannel; label: string }) {
  return (
    <div role="status" aria-busy="true" aria-label={label} className={channel === "email" ? "mail-message-list" : undefined} style={{ overflow: "hidden" }}>
      <span className="sr-only">{label}</span>
      <div aria-hidden>
        {[48, 62, 43, 57, 67, 51, 60, 46, 55].map((width, index) => (
          <div key={index} className={channel === "email" ? "mail-row" : "relative mx-2 my-0.5 flex min-h-[72px] items-center gap-3 rounded-2xl px-3 py-3"}>
            <Bone className="size-12 rounded-full" />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0 flex-1"><Bone className="h-3.5" style={{ width: `${width + 20}%` }} /></div>
                <Bone className="h-2 w-10" />
              </div>
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1"><Bone className="h-3" style={{ width: `${width + 25}%` }} /></div>
                {channel === "whatsapp" && index < 4 && <Bone className="size-5 rounded-full" />}
              </div>
              {channel === "email" && <Bone className="h-2.5" style={{ width: `${width + 15}%` }} />}
            </div>
            {channel === "whatsapp" && (
              <span aria-hidden className="pointer-events-none absolute start-[72px] end-3 -bottom-px h-px bg-border/65" />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function InboxContactSkeleton({ back = false }: { back?: boolean }) {
  return (
    <>
      {back && <Bone className="size-8 rounded-full" />}
      <Bone className="size-10 rounded-full" />
      <div className="min-w-0 flex-1 space-y-2">
        <Bone className="h-3.5 w-28 max-w-[65%]" />
        <Bone className="h-2.5 w-52 max-w-[85%]" />
      </div>
      <Bone className="size-8 rounded-full" />
    </>
  );
}

/** Reused on route entry and while switching an uncached WhatsApp conversation. */
export function InboxConversationSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-busy="true" aria-label={label} className="flex min-h-full flex-col justify-end">
      <span className="sr-only">{label}</span>
      <div aria-hidden className="flex min-h-0 flex-col gap-2">
        {["w-[62%]", "w-[73%]", "w-[82%]", "w-[66%]", "w-[72%]", "w-[78%]", "w-[76%]"].map((width, index) => (
          <div key={index} className="shrink-0">
            {index === 2 && <Bone className="mx-auto my-4 h-2.5 w-20" />}
            <div className={cn("flex", index % 2 === 1 && "justify-end")}>
              <div className={cn("max-w-[88%] space-y-2 rounded-[18px] px-3 py-2 md:max-w-[78%]", width, index % 2 === 1 ? "bg-[color-mix(in_oklab,var(--color-forest)_12%,var(--card))]" : "bg-card")}>
                {index === 5 && <Bone className="mb-2 h-10 w-44 max-w-full rounded-xl" />}
                {index === 6 && <div className="mb-2 space-y-2 rounded-lg bg-muted/50 p-2"><Bone className="h-2 w-20" /><Bone className="h-2.5 w-4/5" /></div>}
                <Bone className="h-3 w-full" />
                {index % 3 === 1 && <Bone className="h-3 w-3/4" />}
                <Bone className="ms-auto h-2 w-10" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function ComposerSkeleton() {
  return (
    <div aria-hidden className="absolute inset-x-0 bottom-0 z-20 border-t border-border/40 bg-card/72 px-2 pt-1.5 pb-[max(8px,env(safe-area-inset-bottom))] backdrop-blur-xl backdrop-saturate-150 md:px-3 md:py-2">
      <div className="flex min-h-14 items-center gap-3 rounded-[22px] border border-border/60 bg-background/80 p-1.5">
        <Bone className="ms-2 size-5 rounded-md" />
        <div className="min-w-0 flex-1"><Bone className="h-3 w-36 max-w-[80%]" /></div>
        <Bone className="hidden h-11 w-24 rounded-full sm:block" />
        <Bone className="size-11 rounded-full" />
      </div>
    </div>
  );
}

export function WhatsAppInboxSkeletonView({ selection = null }: { selection?: string | null }) {
  const { t, dir } = useI18n();
  const label = t("inbox.loading");
  return (
    <div data-inbox-skeleton="whatsapp" dir={dir} className="whatsapp-inbox-screen flex h-full min-h-0 flex-col">
      <InboxSkeletonHeader channel="whatsapp" selection={selection} />
      <div className="whatsapp-inbox-workspace flex min-h-0 flex-1 overflow-hidden bg-card md:gap-4 md:overflow-visible md:bg-transparent">
        <aside className={cn("whatsapp-inbox-list min-w-0 shrink-0 flex-col overflow-hidden border-e md:rounded-3xl md:border-e-0 md:bg-card", selection && "whatsapp-inbox-list--selected")}>
          <SearchAndFilters channel="whatsapp" />
          <div className="min-h-0 flex-1 overflow-hidden"><InboxListSkeleton label={label} /></div>
        </aside>
        <section className={cn("whatsapp-inbox-thread relative min-w-0 flex-1 flex-col overflow-hidden md:rounded-3xl md:bg-card", selection && "whatsapp-inbox-thread--selected")}>
          <div aria-hidden className="absolute inset-x-0 top-0 z-20 flex min-h-16 items-center gap-2 border-b border-border/40 bg-card/72 px-3 backdrop-blur-xl backdrop-saturate-150"><Bone className="size-11 rounded-full md:hidden" /><InboxContactSkeleton /></div>
          <div className="whatsapp-inbox-messages min-h-0 flex-1 overflow-hidden px-3 pt-20 pb-22 md:px-5 md:pt-21 md:pb-24"><InboxConversationSkeleton label={label} /></div>
          <ComposerSkeleton />
        </section>
      </div>
    </div>
  );
}

export function WhatsAppInboxSkeleton() {
  const selection = useSearchParams().get("conversation");
  return <WhatsAppInboxSkeletonView selection={selection} />;
}

/** Uses the mailbox's own pane and reader classes so its geometry stays in sync. */
export function EmailInboxSkeletonView({ selection = null }: { selection?: string | null }) {
  const { t, dir } = useI18n();
  const label = t("inbox.loading");
  return (
    <section data-inbox-skeleton="email" dir={dir} className={cn("mailbox", selection && "mailbox--reading")}>
      <InboxSkeletonHeader channel="email" selection={selection} />
      <div className="mail-layout">
        <aside className="mail-list-pane">
          <SearchAndFilters channel="email" />
          <InboxListSkeleton channel="email" label={label} />
          <div aria-hidden className="flex min-h-11 shrink-0 items-center justify-center border-t"><Bone className="h-2.5 w-24" /></div>
        </aside>
        <div role="status" aria-busy="true" aria-label={label} className="mail-reader">
          <span className="sr-only">{label}</span>
          <div aria-hidden className="mail-reader-toolbar"><InboxContactSkeleton back /></div>
          <div aria-hidden className="mail-reader-scroll flex flex-col !overflow-hidden">
            <div className="mb-5 flex h-7 shrink-0 items-center"><Bone className="h-5 w-[88%]" /></div>
            <div className="mail-message flex min-h-0 flex-1 flex-col overflow-hidden">
              <div className="flex items-center gap-3">
                <Bone className="size-9 rounded-full" />
                <div className="min-w-0 flex-1 space-y-2"><Bone className="h-3.5 w-24 max-w-full" /><Bone className="h-2.5 w-44 max-w-full" /></div>
                <Bone className="h-2.5 w-20" />
              </div>
              <Bone className="ms-12 mt-3 h-2.5 w-1/2" />
              <div className="mail-body-tools">
                {["w-20", "w-36", "w-32"].map((width) => <Bone key={width} className={cn("h-8 rounded-full", width)} />)}
              </div>
              <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden px-3 py-6">
                <Bone className="h-3 w-24" />
                <Bone className="h-3 w-2/3" />
                <Bone className="mt-3 h-3 w-[92%]" />
                <Bone className="h-3 w-4/5" />
                <Bone className="h-3 w-1/2" />
                <Bone className="mt-4 h-28 w-3/4 rounded-xl" />
              </div>
            </div>
            <div className="mail-reply-actions shrink-0">
              {["w-20", "w-24", "w-24"].map((width, index) => <Bone key={index} className={cn("h-10 max-w-[30%] rounded-xl", width)} />)}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export function EmailInboxSkeleton() {
  const selection = useSearchParams().get("thread");
  return <EmailInboxSkeletonView selection={selection} />;
}
