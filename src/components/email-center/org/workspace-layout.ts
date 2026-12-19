/** The app shell owns the page gutters, content width, and mobile safe-area padding. */
export const EMAIL_WORKSPACE_CLASS = "w-full min-w-0 space-y-5";
export const EMAIL_OVERVIEW_GRID_CLASS = "grid min-w-0 gap-5 lg:grid-cols-2";
export const EMAIL_TABS = ["overview", "rules", "activity", "templates"] as const;
export type EmailTab = (typeof EMAIL_TABS)[number];
export const EMAIL_TABS_LIST_CLASS = "grid w-full grid-cols-2 gap-1 rounded-2xl bg-card p-1 sm:w-fit sm:grid-cols-4";
export const EMAIL_TAB_TRIGGER_CLASS = "px-4 text-xs data-active:text-[var(--color-ink-solid)] sm:px-5 sm:text-sm";
