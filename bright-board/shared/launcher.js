// BR launcher geometry: proportional placement, safe-bounds clamping, drag threshold and menu
// placement toward free space. Pure functions so they are tested without a browser.

export const DRAG_THRESHOLD = 6; // logical px before a press becomes a move instead of a tap
export const MARGIN = 12;

// Stores position as fractions of the free area, so it survives rotation and resolution changes.
export function toProportional({ x, y }, bounds, size) {
  const fw = Math.max(1, bounds.width - size - 2 * MARGIN);
  const fh = Math.max(1, bounds.height - size - 2 * MARGIN);
  return { px: clamp01((x - MARGIN) / fw), py: clamp01((y - MARGIN) / fh) };
}

export function fromProportional({ px, py }, bounds, size) {
  return clampToBounds({
    x: MARGIN + px * (bounds.width - size - 2 * MARGIN),
    y: MARGIN + py * (bounds.height - size - 2 * MARGIN),
  }, bounds, size);
}

// Keeps the launcher fully inside the board, clear of reserved strips (toolbars, safe areas).
export function clampToBounds({ x, y }, bounds, size, reserved = {}) {
  const top = MARGIN + (reserved.top || 0);
  const left = MARGIN + (reserved.left || 0);
  const right = bounds.width - size - MARGIN - (reserved.right || 0);
  const bottom = bounds.height - size - MARGIN - (reserved.bottom || 0);
  return {
    x: Math.round(Math.min(Math.max(left, x), Math.max(left, right))),
    y: Math.round(Math.min(Math.max(top, y), Math.max(top, bottom))),
  };
}

// Default corner: low, and on the side away from the writing hand, so the arm does not lie over the
// tools it opens.
export function defaultPosition(hand, bounds, size, reserved = {}) {
  const x = hand === 'left' ? bounds.width - size - MARGIN - (reserved.right || 0) : MARGIN + (reserved.left || 0);
  return clampToBounds({ x, y: bounds.height - size - MARGIN - (reserved.bottom || 0) }, bounds, size, reserved);
}

// Snaps to the nearest edge when docking is on and the launcher is close to it.
export function dock(pos, bounds, size, distance = 48) {
  const out = { ...pos };
  if (pos.x - MARGIN < distance) out.x = MARGIN;
  if (bounds.width - size - MARGIN - pos.x < distance) out.x = bounds.width - size - MARGIN;
  if (pos.y - MARGIN < distance) out.y = MARGIN;
  if (bounds.height - size - MARGIN - pos.y < distance) out.y = bounds.height - size - MARGIN;
  return out;
}

export function isDrag(start, current, threshold = DRAG_THRESHOLD) {
  return Math.hypot(current.x - start.x, current.y - start.y) > threshold;
}

// Opens the menu toward the side with the most room; if nothing fits, it becomes scrollable
// (maxHeight) rather than spilling off-screen.
export function menuPlacement(launcher, size, menu, bounds, gap = 14) {
  const room = {
    right: bounds.width - (launcher.x + size) - gap - MARGIN,
    left: launcher.x - gap - MARGIN,
    above: launcher.y - gap - MARGIN,
    below: bounds.height - (launcher.y + size) - gap - MARGIN,
  };
  let x, y, side;
  if (room.right >= menu.width) { side = 'right'; x = launcher.x + size + gap; }
  else if (room.left >= menu.width) { side = 'left'; x = launcher.x - gap - menu.width; }
  else { side = room.above > room.below ? 'above' : 'below'; x = launcher.x + size / 2 - menu.width / 2; }
  if (side === 'right' || side === 'left') y = launcher.y + size - menu.height;
  else y = side === 'above' ? launcher.y - gap - menu.height : launcher.y + size + gap;
  const maxHeight = Math.max(160, bounds.height - 2 * MARGIN);
  const h = Math.min(menu.height, maxHeight);
  x = Math.min(Math.max(MARGIN, x), Math.max(MARGIN, bounds.width - menu.width - MARGIN));
  y = Math.min(Math.max(MARGIN, y), Math.max(MARGIN, bounds.height - h - MARGIN));
  return { x: Math.round(x), y: Math.round(y), side, maxHeight };
}

const clamp01 = (v) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));
