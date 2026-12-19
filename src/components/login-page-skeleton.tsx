import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";
import { AUTH_DESKTOP_LAYOUT } from "@/lib/auth/auth-layout-mode";
import "./auth-page.css";
import "./auth-minimal-desktop.css";

type BoneTone = "default" | "ink" | "light";

const INVOICE_SKELETON_ROWS = [
  { item: "w-24", qty: "w-4", amount: "w-11" },
  { item: "w-[70px]", qty: "w-4", amount: "w-11" },
  { item: "w-14", qty: "w-3", amount: "w-9" },
] as const;

const SALES_SKELETON_BARS = [26, 34, 24, 32, 44, 38, 52, 48, 56, 62, 58, 76] as const;

function Bone({
  className,
  tone = "default",
  as: Tag = "div",
  style,
}: {
  className?: string;
  tone?: BoneTone;
  as?: "div" | "span";
  style?: CSSProperties;
}) {
  return (
    <Tag
      className={cn(
        "erp-ld-bone",
        tone === "ink" && "erp-ld-bone-ink",
        tone === "light" && "erp-ld-bone-light",
        className,
      )}
      style={style}
    />
  );
}

function BrandPanelSkeleton() {
  return (
    <section className="auth-brand-panel pointer-events-none select-none" aria-hidden="true">
      <div className="auth-brand-bg" aria-hidden="true" />
      <header className="auth-brand-header">
        <div className="auth-wordmark" dir="ltr">
          <span className="auth-wordmark-tile">
            <Bone tone="light" className="size-8 rounded-[10px]! lg:size-9 lg:rounded-[12px]!" />
          </span>
          <div className="flex items-baseline gap-1.5 lg:gap-2">
            <Bone tone="light" className="h-[22px] w-[104px] rounded-md! lg:h-[26px] lg:w-[122px]" />
            <Bone tone="light" className="h-[11px] w-7 rounded-sm! lg:h-3 lg:w-8" />
          </div>
        </div>

        <ul className="auth-lang-pill">
          <li data-active="true">
            <Bone className="my-[2.75px] h-3.5 w-6 rounded-full!" />
          </li>
          <li>
            <Bone tone="light" className="my-[2.75px] h-3.5 w-[74px] rounded-full!" />
          </li>
          <li>
            <Bone tone="light" className="my-[2.75px] h-3.5 w-7 rounded-full!" />
          </li>
        </ul>

        <div className="auth-mobile-action">
          <div className="auth-top-link">
            <Bone tone="light" className="h-3.5 w-[76px] rounded-full!" />
          </div>
        </div>
      </header>

      <div className="auth-marketing-copy">
        <div className="auth-brand-title flex min-h-[1.02em] max-w-full items-center justify-center gap-[0.26em]">
          <Bone tone="light" className="h-[0.82em] w-[5.4em] max-w-[60%] rounded-[10px]! lg:rounded-[14px]!" />
          <Bone
            tone="light"
            className="h-[0.82em] w-[3.3em] max-w-[36%] rounded-[10px]! bg-[rgb(217_237_191/32%)]! lg:rounded-[14px]!"
          />
        </div>
      </div>

      <div className="auth-stage">
        <div className="auth-stage-col auth-stage-main">
          <div className="auth-invoice-card">
            <div className="auth-invoice-letterhead">
              <Bone className="h-3.5 w-[98px] rounded-sm!" />
              <span className="auth-invoice-posted border-[rgb(39_75_63/28%)]!">
                <Bone as="span" className="my-[1px] block h-2.5 w-9 rounded-full!" />
              </span>
            </div>
            <div className="auth-invoice-subhead">
              <div className="flex items-center gap-1.5">
                <Bone className="h-[19px] w-[62px] rounded-sm!" />
                <Bone className="h-3.5 w-10 rounded-[4px]!" />
              </div>
              <Bone className="h-3 w-[64px] rounded-sm!" />
            </div>

            <div className="auth-invoice-rule" />

            <div className="auth-invoice-party-row">
              <Bone className="h-3 w-11 rounded-sm!" />
              <Bone className="h-3.5 w-[108px] rounded-sm!" />
            </div>

            <div className="auth-invoice-table-wrap">
              <table className="auth-invoice-table">
                <thead>
                  <tr>
                    <th>
                      <Bone className="h-2.5 w-16 rounded-sm!" />
                    </th>
                    <th className="auth-invoice-col-qty">
                      <Bone className="ml-auto h-2.5 w-6 rounded-sm!" />
                    </th>
                    <th className="auth-invoice-col-amount">
                      <Bone className="ml-auto h-2.5 w-12 rounded-sm!" />
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {INVOICE_SKELETON_ROWS.map((row, index) => (
                    <tr key={index}>
                      <td>
                        <Bone className={cn("h-[15px] rounded-sm!", row.item)} />
                      </td>
                      <td className="auth-invoice-col-qty">
                        <Bone className={cn("ml-auto h-[15px] rounded-sm!", row.qty)} />
                      </td>
                      <td className="auth-invoice-col-amount">
                        <Bone className={cn("ml-auto h-[15px] rounded-sm!", row.amount)} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="auth-invoice-bottom">
              <dl className="auth-invoice-totals flex flex-col gap-1.5">
                <div className="items-center">
                  <dt>
                    <Bone as="span" className="block h-3 w-12 rounded-sm!" />
                  </dt>
                  <dd>
                    <Bone as="span" className="block h-3 w-10 rounded-sm!" />
                  </dd>
                </div>
                <div className="items-center">
                  <dt>
                    <Bone as="span" className="block h-3 w-[74px] rounded-sm!" />
                  </dt>
                  <dd>
                    <Bone as="span" className="block h-3 w-8 rounded-sm!" />
                  </dd>
                </div>
                <div className="auth-invoice-grand">
                  <dt>
                    <Bone as="span" className="block h-3 w-14 rounded-sm!" />
                  </dt>
                  <dd>
                    <Bone as="span" className="block h-[25px] w-[78px] rounded-md!" />
                  </dd>
                </div>
              </dl>

              <div className="auth-invoice-footer-row">
                <div className="auth-invoice-qr-block">
                  <Bone className="auth-invoice-qr rounded-md!" />
                  <div className="space-y-1.5">
                    <Bone className="h-2.5 w-[72px] rounded-sm!" />
                    <Bone className="h-2 w-[92px] rounded-sm!" />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="auth-stage-col auth-stage-side">
          <div className="auth-sales-card">
            <div className="auth-sales-head">
              <Bone tone="ink" className="h-3 w-[94px] rounded-sm!" />
              <span className="auth-sales-pill">
                <Bone as="span" tone="light" className="my-[1.5px] block h-2.5 w-10 rounded-full!" />
              </span>
            </div>
            <Bone tone="ink" className="mt-1.5 h-[30px] w-[114px] rounded-md!" />
            <div className="auth-sales-chart">
              <div className="flex h-[68px] min-h-[62px] flex-1 items-end gap-[6px] border-b border-[rgb(39_75_63/20%)] pt-2">
                {SALES_SKELETON_BARS.map((height, index) => (
                  <Bone
                    key={index}
                    tone="ink"
                    className="flex-1 rounded-t-[3px]! rounded-b-none!"
                    style={{ height: `${height}%` }}
                  />
                ))}
              </div>
              <div className="auth-sales-axis" dir="ltr">
                {[0, 1, 2, 3, 4].map((tick) => (
                  <Bone key={tick} tone="ink" className="h-2.5 w-3.5 rounded-sm!" />
                ))}
              </div>
            </div>
          </div>

          <div className="auth-wa-card">
            <div className="auth-wa-head">
              <Bone className="size-[22px] shrink-0 rounded-full!" />
              <Bone className="ml-1 h-3.5 w-[86px] rounded-sm!" />
              <Bone className="size-[15px] shrink-0 rounded-full!" />
            </div>
            <div className="auth-wa-canvas">
              <div className="auth-wa-bubble">
                <div className="auth-wa-file border-l-[rgb(229_72_77/35%)]!">
                  <Bone className="h-[19px] w-[26px] shrink-0 rounded-[4px]!" />
                  <div className="min-w-0 flex-1 space-y-1">
                    <Bone className="h-3 w-[118px] max-w-full rounded-sm!" />
                    <Bone className="h-2.5 w-[74px] max-w-full rounded-sm!" />
                  </div>
                </div>
                <div className="mx-[2px] mt-1.5 space-y-1.5">
                  <Bone tone="ink" className="h-3 w-[94%] rounded-sm!" />
                  <Bone tone="ink" className="h-3 w-[56%] rounded-sm!" />
                </div>
                <div className="auth-wa-ticks mt-1">
                  <Bone tone="ink" className="h-2.5 w-14 rounded-sm!" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <ul className="auth-marketing-facts">
        <li>
          <Bone tone="light" className="h-3.5 w-[84px] rounded-sm!" />
          <span className="auth-provider-stack">
            {[0, 1, 2, 3].map((dot) => (
              <span key={dot} className="auth-provider-dot">
                <Bone className="size-4 rounded-full!" />
              </span>
            ))}
          </span>
        </li>
        <li>
          <Bone tone="light" className="size-4 shrink-0 rounded-sm!" />
          <Bone tone="light" className="h-3.5 w-[124px] rounded-sm!" />
        </li>
      </ul>
    </section>
  );
}

function FormColumnSkeleton() {
  return (
    <div className="auth-scroll-column pointer-events-none select-none" aria-hidden="true">
      <div className="auth-top-bar">
        <Bone className="h-3.5 w-[116px] rounded-sm!" />
        <div className="auth-top-link">
          <Bone className="h-3.5 w-[84px] rounded-full!" />
        </div>
      </div>

      <div className="auth-main">
        <div className="auth-form">
          <div className="auth-form-header">
            <Bone className="h-[29px] w-[96px] rounded-md! lg:h-[31px] lg:w-[104px]" />
            <Bone className="mt-2.5 h-[15px] w-[264px] max-w-[90%] rounded-sm!" />
          </div>

          <div className="auth-method-tabs">
            <div className="flex min-h-[44px] items-center justify-center gap-2 rounded-[11px] bg-white shadow-[0_1px_2px_rgb(0_0_0/8%),0_2px_8px_rgb(39_75_63/10%)] lg:min-h-[40px]">
              <Bone className="size-4 shrink-0 rounded-sm!" />
              <Bone className="h-3.5 w-16 rounded-sm!" />
            </div>
            <div className="flex min-h-[44px] items-center justify-center gap-2 rounded-[11px] lg:min-h-[40px]">
              <Bone className="size-4 shrink-0 rounded-sm!" />
              <Bone className="h-3.5 w-20 rounded-sm!" />
            </div>
          </div>

          <div className="auth-form-fields">
            <div className="auth-float-group">
              <div className="auth-float-label-row">
                <Bone className="h-[15px] w-[144px] rounded-sm!" />
              </div>
              <div className="auth-float-field flex items-center gap-3 px-4">
                <Bone className="size-[18px] shrink-0 rounded-sm!" />
                <Bone className="h-3.5 w-[216px] max-w-[78%] rounded-sm!" />
              </div>
            </div>

            <div className="auth-float-group">
              <div className="auth-float-label-row">
                <Bone className="h-[15px] w-[68px] rounded-sm!" />
                <Bone className="h-[15px] w-[108px] rounded-sm!" />
              </div>
              <div className="auth-float-field flex items-center justify-between gap-3 px-4">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <Bone className="size-[18px] shrink-0 rounded-sm!" />
                  <Bone className="h-3.5 w-28 max-w-[60%] rounded-sm!" />
                </div>
                <Bone className="size-[18px] shrink-0 rounded-full!" />
              </div>
            </div>
          </div>

          <div className="auth-submit flex items-center justify-center">
            <Bone tone="light" className="h-4 w-[58px] rounded-sm!" />
            <span className="auth-submit-arrow">
              <Bone as="span" tone="ink" className="block size-3 rounded-full!" />
            </span>
          </div>

          <div className="auth-divider">
            <Bone className="h-3 w-[104px] rounded-sm!" />
          </div>

          <div className="auth-secondary-btn cursor-default!">
            <Bone className="size-5 shrink-0 rounded-full!" />
            <Bone className="h-3.5 w-[196px] max-w-[72%] rounded-sm!" />
          </div>

          <div className="auth-protected">
            <Bone className="size-4 shrink-0 rounded-full!" />
            <Bone className="h-3 w-[176px] max-w-[70vw] rounded-sm!" />
          </div>
        </div>
      </div>

      <div className="auth-page-footer">
        <div className="auth-footer-start">
          <Bone className="h-3.5 w-[204px] rounded-sm!" />
        </div>
        <div className="auth-footer-operator">
          <Bone className="h-3.5 w-[208px] rounded-sm!" />
        </div>
        <Bone className="h-3.5 w-[260px] max-w-[85%] rounded-sm!" />
      </div>
    </div>
  );
}

function MinimalDesktopSkeleton() {
  return (
    <div className="auth-minimal-skeleton-stage pointer-events-none select-none" aria-hidden="true">
      <div className="auth-minimal-skeleton-card">
        <div className="mb-6 flex flex-col items-center">
          <Bone className="mb-3.5 size-11 rounded-[12px]!" />
          <Bone className="h-[22px] w-[176px] rounded-md!" />
        </div>
        <div className="flex flex-col gap-3.5">
          <div className="flex flex-col gap-1.5">
            <Bone className="h-3.5 w-[138px] rounded-sm!" />
            <Bone className="h-11 w-full rounded-[10px]!" />
          </div>
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <Bone className="h-3.5 w-[64px] rounded-sm!" />
              <Bone className="h-3 w-[104px] rounded-sm!" />
            </div>
            <Bone className="h-11 w-full rounded-[10px]!" />
          </div>
        </div>
        <Bone tone="ink" className="mt-[18px] h-11 w-full rounded-[10px]!" />
        <Bone className="mt-2.5 h-11 w-full rounded-[10px]!" />
        <div className="my-5 flex items-center gap-3">
          <div className="h-px flex-1 bg-[#eceae4]" />
          <Bone className="h-3 w-[94px] rounded-sm!" />
          <div className="h-px flex-1 bg-[#eceae4]" />
        </div>
        <Bone className="h-11 w-full rounded-[10px]!" />
      </div>
      <Bone className="mt-5 h-3.5 w-[248px] rounded-sm!" />
    </div>
  );
}

/** Matches AuthSplitPage / AuthMinimalPage + LoginForm desktop (>=1024px) and mobile (<1024px) layouts. */
export function LoginPageSkeleton({ label = "Loading sign in" }: { label?: string }) {
  const isMinimalDesktop = AUTH_DESKTOP_LAYOUT === "minimal";
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      data-login-page-skeleton=""
      className={isMinimalDesktop ? "auth-page auth-minimal-desktop" : "auth-page"}
    >
      <span className="sr-only">{label}</span>
      {isMinimalDesktop ? <div className="auth-minimal-bg" aria-hidden="true" /> : null}
      <BrandPanelSkeleton />
      <FormColumnSkeleton />
      {isMinimalDesktop ? <MinimalDesktopSkeleton /> : null}
    </div>
  );
}
