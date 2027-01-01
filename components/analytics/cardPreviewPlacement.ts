type Box = {left: number; right: number; top: number; bottom: number};
const MARGIN = 12, TALLEST = 620;

/** The largest place for a card beside its small picture that stays inside the window and never covers the picture. */
export function placeCardPreview(anchor: Box, ratio: number, view: {width: number; height: number}) {
  const right = view.width - anchor.right - 2 * MARGIN, left = anchor.left - 2 * MARGIN;
  const room = Math.max(right, left, 0);
  const height = Math.min(TALLEST, view.height - 2 * MARGIN, room / ratio), width = height * ratio;
  const middle = (anchor.top + anchor.bottom) / 2 - height / 2;
  return {
    width, height,
    left: right >= left ? anchor.right + MARGIN : anchor.left - MARGIN - width,
    top: Math.max(MARGIN, Math.min(middle, view.height - MARGIN - height)),
  };
}
