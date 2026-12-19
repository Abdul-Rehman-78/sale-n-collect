import type { CSSProperties } from "react";

/**
 * Shared row-selection motion, the same one the bank statement review grid uses:
 * a selected row's band slides in from the left, and the checkbox pops when toggled.
 */

/** Keyframes for the slide-in band. Render once per table with `<style>{ROW_SLIDE_CSS}</style>`. */
export const ROW_SLIDE_CSS = "@keyframes bank-row-slide{from{background-size:0% 100%}to{background-size:100% 100%}}";

/** Inline style for a selected row. `color` is the band colour (a light tint). */
export function rowSelectStyle(color: string): CSSProperties {
  return {
    backgroundImage: `linear-gradient(${color}, ${color})`,
    backgroundRepeat: "no-repeat",
    backgroundSize: "100% 100%",
    animation: "bank-row-slide 320ms ease-out",
  };
}

export const POP_ON = { scale: [0.8, 1.18, 1] };
export const POP_OFF = { scale: [1, 0.88, 1] };
export const POP_TRANSITION = { duration: 0.34, ease: "easeOut" as const };
