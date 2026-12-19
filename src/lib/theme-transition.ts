export type ThemeName = "light" | "dark";

const THEME_TRANSITION_MS = 400;
const ICON_ANIMATION_MS = 220;

export function wait(ms: number) {
  return new Promise<void>((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

export function applyThemeWithTransition(setTheme: (theme: ThemeName) => void, nextTheme: ThemeName) {
  const root = document.documentElement;
  root.classList.add("theme-transition");
  setTheme(nextTheme);
  window.setTimeout(() => root.classList.remove("theme-transition"), THEME_TRANSITION_MS);
}

export async function toggleThemeWithAnimation(
  setTheme: (theme: ThemeName) => void,
  nextTheme: ThemeName,
  onIconAnimate?: () => void
) {
  onIconAnimate?.();
  await wait(ICON_ANIMATION_MS);
  applyThemeWithTransition(setTheme, nextTheme);
}

export { ICON_ANIMATION_MS, THEME_TRANSITION_MS };
