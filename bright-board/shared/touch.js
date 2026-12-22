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

// A new finger lands `distance` from the nearest finger that is writing.
//   'write'  someone else: it gets its own stroke
//   'ignore' the same hand resting, or anything that would move the page under a writer
//   'pinch'  the same hand's second finger: zoom, and drop the mark the first one made
export function secondTouch({ distance, written, writers, reach }) {
  if (distance >= (written ? Math.min(reach.palm, reach.hand) : reach.hand)) return 'write';
  if (written || writers > 1) return 'ignore';
  return 'pinch';
}
