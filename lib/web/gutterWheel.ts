const WHEEL_LINE_HEIGHT = 16;

/** Scroll the visible screen as if a vertical wheel event landed in the column. */
export function scrollFromGutter(event: WheelEvent, column: HTMLElement): boolean {
  const { ctrlKey, shiftKey, deltaMode, deltaX, deltaY, defaultPrevented } = event;
  if (
    defaultPrevented || ctrlKey || shiftKey || !deltaY ||
    Math.abs(deltaX) >= Math.abs(deltaY)
  ) {
    return false;
  }

  const { left, width, top, height } = column.getBoundingClientRect();
  const centerX = left + width / 2;
  // The cursor can be beside a fixed header or footer. Try the middle of the
  // screen as a fallback, without targeting hidden screens or dialogs.
  const points = [event.clientY, top + height / 2];
  for (const y of points) {
    let target = column.ownerDocument.elementFromPoint(centerX, y);
    if (!column.contains(target)) continue;

    while (target && target !== column) {
      if (target instanceof HTMLElement && target.scrollHeight > target.clientHeight) {
        const { overflowY } = getComputedStyle(target);
        if (overflowY === "auto" || overflowY === "scroll") {
          const multiplier = deltaMode === 1
            ? WHEEL_LINE_HEIGHT
            : deltaMode === 2 ? target.clientHeight : 1;
          const position = target.scrollTop;
          target.scrollTop += deltaY * multiplier;
          if (target.scrollTop !== position) return true;
        }
      }
      target = target.parentElement;
    }
  }
  return false;
}
