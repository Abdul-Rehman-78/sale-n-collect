export function clampMenuToViewport(
  rect: DOMRect,
  options: { minWidth?: number; margin?: number; gap?: number; maxHeight?: number } = {}
) {
  const margin = options.margin ?? 8;
  const gap = options.gap ?? 8;
  const maxHeight = options.maxHeight ?? 288;
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;

  const width = Math.min(
    Math.max(rect.width, options.minWidth ?? 120),
    viewportWidth - margin * 2
  );

  let left = rect.left;
  if (left + width > viewportWidth - margin) {
    left = viewportWidth - width - margin;
  }
  if (left < margin) {
    left = margin;
  }

  let top = rect.bottom + gap;
  if (top + maxHeight > viewportHeight - margin) {
    const above = rect.top - gap - maxHeight;
    if (above >= margin) {
      top = above;
    }
  }

  return { top, left, width };
}
