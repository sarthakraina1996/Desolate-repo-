// Display sizes, layout recommendations and the fit check that decides which split layouts are
// actually usable. Recommendations are configurable starting points; the fit check (measured
// space after toolbars and dividers) always has the final say. Physical size is what the person
// confirmed, never a guess from pixels.

export const DIAGONALS = [
  { value: 'laptop', label: 'Laptop' },
  { value: 'tablet', label: 'Tablet' },
  ...[32, 43, 55, 65, 75, 86, 96, 98].map((n) => ({ value: String(n), label: `${n} inches` })),
  { value: 'custom', label: 'Custom' },
  { value: 'unknown', label: 'Unknown' },
];

export const LAYOUTS = {
  single: { label: 'Single', panes: 1 },
  two: { label: 'Two panes', panes: 2 },
  three: { label: 'Three panes', panes: 3 },
  four: { label: 'Four panes', panes: 4 },
};

export const MIN_PANE = { width: 480, height: 320 }; // logical px of content, plus a pane header
export const PANE_HEADER = 56;
export const DIVIDER = 12;

// Starting recommendations from the master prompt (section 8).
export function recommendation(diagonal, customInches) {
  const inches = diagonal === 'custom' ? Number(customInches) || null : Number(diagonal) || null;
  if (diagonal === 'laptop' || diagonal === 'tablet' || (inches && inches < 32)) {
    return { suggested: 'single', offer: ['single', 'two'] };
  }
  if (!inches) return { suggested: 'single', offer: ['single', 'two', 'three', 'four'], unknown: true };
  if (inches < 55) return { suggested: 'two', offer: ['single', 'two'], comfortableOnly: true };
  if (inches < 75) return { suggested: 'two', offer: ['single', 'two', 'three'] };
  return { suggested: 'two', offer: ['single', 'two', 'three', 'four'] };
}

// Pane rectangles for a layout inside a content box. ratio is the main split (0.3–0.7).
export function paneRects(kind, box, { ratio = 0.5, portrait = box.height > box.width } = {}) {
  const { width: W, height: H } = box;
  const d = DIVIDER;
  const r = Math.min(0.7, Math.max(0.3, ratio));
  if (kind === 'single') return [{ x: 0, y: 0, width: W, height: H }];
  if (kind === 'two') {
    if (portrait) {
      const h1 = Math.round((H - d) * r);
      return [{ x: 0, y: 0, width: W, height: h1 }, { x: 0, y: h1 + d, width: W, height: H - h1 - d }];
    }
    const w1 = Math.round((W - d) * r);
    return [{ x: 0, y: 0, width: w1, height: H }, { x: w1 + d, y: 0, width: W - w1 - d, height: H }];
  }
  if (kind === 'three') {
    // One large plus two small.
    if (portrait) {
      const h1 = Math.round((H - d) * r);
      const w2 = Math.round((W - d) / 2);
      return [
        { x: 0, y: 0, width: W, height: h1 },
        { x: 0, y: h1 + d, width: w2, height: H - h1 - d },
        { x: w2 + d, y: h1 + d, width: W - w2 - d, height: H - h1 - d },
      ];
    }
    const w1 = Math.round((W - d) * r);
    const h2 = Math.round((H - d) / 2);
    return [
      { x: 0, y: 0, width: w1, height: H },
      { x: w1 + d, y: 0, width: W - w1 - d, height: h2 },
      { x: w1 + d, y: h2 + d, width: W - w1 - d, height: H - h2 - d },
    ];
  }
  if (kind === 'four') {
    const w1 = Math.round((W - d) * r);
    const h1 = Math.round((H - d) / 2);
    return [
      { x: 0, y: 0, width: w1, height: h1 },
      { x: w1 + d, y: 0, width: W - w1 - d, height: h1 },
      { x: 0, y: h1 + d, width: w1, height: H - h1 - d },
      { x: w1 + d, y: h1 + d, width: W - w1 - d, height: H - h1 - d },
    ];
  }
  throw new Error(`Unknown layout ${kind}`);
}

// A layout fits when every pane keeps at least the minimum content region below its header.
export function fits(kind, box, opts = {}, min = MIN_PANE) {
  return paneRects(kind, box, opts).every((p) => p.width >= min.width && p.height - PANE_HEADER >= min.height);
}

// Which layouts to show and which to use, given the measured content box. Never squeezes:
// if the preferred layout does not fit, it steps down and says why.
export function plan(box, diagonal, preferred, opts = {}) {
  const rec = recommendation(diagonal, opts.customInches);
  const order = ['four', 'three', 'two', 'single'];
  const usable = Object.keys(LAYOUTS).filter((k) => fits(k, box, opts));
  const offered = rec.offer.filter((k) => usable.includes(k));
  if (!offered.includes('single')) offered.unshift('single');
  const want = preferred || rec.suggested;
  let use = want;
  let reason = null;
  if (!usable.includes(want)) {
    use = order.slice(order.indexOf(want)).find((k) => usable.includes(k)) || 'single';
    reason = `${LAYOUTS[want].label} needs at least ${MIN_PANE.width} × ${MIN_PANE.height} px per pane. This window fits ${LAYOUTS[use].label.toLowerCase()}; your content is kept and you can switch with tabs.`;
  }
  return { suggested: rec.suggested, offered, usable, use, reason, unknownSize: !!rec.unknown };
}

// Arrangement chosen in the split dialog: auto follows the window's orientation, side puts
// panes next to each other, stack puts them one above the other (portrait stacking).
export const ARRANGEMENTS = { auto: 'Match the screen', side: 'Side by side', stack: 'Stacked' };
export const SPLITS = [{ ratio: 0.5, label: '50 / 50' }, { ratio: 0.6, label: '60 / 40' }, { ratio: 0.4, label: '40 / 60' }];

export function layoutOpts(layout = {}) {
  const o = { ratio: layout.ratio ?? 0.5 };
  if (layout.arrangement === 'stack') o.portrait = true;
  else if (layout.arrangement === 'side') o.portrait = false;
  return o;
}

export function describeLayout(kind) {
  return {
    single: 'One full-size board.',
    two: 'Recommended for a document and a whiteboard.',
    three: 'One large pane with two smaller references.',
    four: 'A 2 × 2 grid for reviews and planning.',
  }[kind];
}
