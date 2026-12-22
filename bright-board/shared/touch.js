// Whose hand is it? When a second finger lands on a surface where another is writing, it may be
// the same hand (a pinch, a resting palm) or a second person. A panel does not say, so the
// decision rests on real distance and on whether the first finger has really begun to write.
// Distances are worked out from the confirmed diagonal; without one, from cautious guesses.

const HAND = 10;     // inches: the widest pinch one hand makes
const PALM = 7;      // inches: from the tip of a stylus to the far edge of the palm that holds it
const WROTE_MS = 180; // a pinch lands both fingers within this, before either has gone far
const WROTE_PX = 14;

const ASSUMED = { laptop: 14, tablet: 11, touchboard: 65, monitor: 24 };

// CSS pixels that a hand and a palm cover on this screen.
export function handReach(profile, screen) {
  const w = Number(screen?.width) || 1920, h = Number(screen?.height) || 1080;
  const known = profile?.diagonal === 'custom' ? Number(profile.customInches) : ASSUMED[profile?.diagonal] || Number(profile?.diagonal);
  const inches = known > 0 ? known : ASSUMED[profile?.device] || 14;
  const px = Math.hypot(w, h) / inches;
  const sure = !!profile?.confirmed && known > 0;
  // A panel often starts out taken for a laptop. Until someone confirms the size, a finger that lands
  // a third of the screen away from one that is writing counts as someone else's.
  return { hand: HAND * px, palm: sure ? PALM * px : Math.min(PALM * px, Math.max(w, h) * 0.35) };
}

export const hasWritten = (ms, travelled) => ms >= WROTE_MS && travelled >= WROTE_PX;

// Writing together: the place, counted from 0, that a point `x` from the left edge falls in.
export const placeAt = (x, width, count) => Math.min(count - 1, Math.max(0, Math.floor((x / Math.max(1, width)) * count)));

// A finger lands in a shared place. `pen` is how far the nearest pen is that writes or has just
// written, `finger` how far the nearest finger that writes in another place is.
// True when it is a palm or a second finger, not somebody's hand that wants to write.
export function restingTouch({ pen = Infinity, finger = Infinity, penPlace, taken, reach }) {
  return penPlace || taken || pen < reach.palm || finger < reach.palm * 0.43; // 3 inches across the line between two places
}

// A new finger lands `distance` from the nearest finger that is writing.
//   'write'  someone else: it gets its own stroke
//   'ignore' the same hand resting, or anything that would move the page under a writer
//   'pinch'  the same hand's second finger: zoom, and drop the mark the first one made
export function secondTouch({ distance, written, writers, reach }) {
  if (distance >= (written ? Math.min(reach.palm, reach.hand) : reach.hand)) return 'write';
  if (written || writers > 1) return 'ignore';
  return 'pinch';
}
