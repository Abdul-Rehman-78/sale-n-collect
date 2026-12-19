/**
 * Controls the desktop (>= 1024px) layout for /login and /signup.
 * Mobile (< 1024px) always renders the classic forest-header + rising-sheet view unchanged.
 * Change to "split" to instantly revert desktop /login and /signup back to AuthSplitPage.
 */
export const AUTH_DESKTOP_LAYOUT: "minimal" | "split" = "minimal";
