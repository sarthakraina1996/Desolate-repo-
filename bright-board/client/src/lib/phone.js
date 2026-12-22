// Bright Board is for tablets, laptops and big screens. A phone is told so, and can still be
// used to join a live class, check in or watch a recording.
//
// What counts as a phone: a short screen side under 600 (Android's own line between phones and
// tablets) on a device that says it is mobile. A classroom panel often reports 960 by 540, and
// Chrome calls it mobile for that, so from 500 up the shape decides: panels are 16:9, phones
// much longer. A small window on a laptop is not a phone. The Android app decides for itself.
import { useEffect, useState } from 'react';
import { app } from './native.js';

export function phoneLike({ side, long = 0, ua = '', mobile = false, touch = 0 }) {
  if (side >= 600 || !side) return false;
  if (side >= 500 && long && long / side < 1.9) return false;
  if (mobile || /iPhone|iPod|Android.+Mobile|Windows Phone/.test(ua)) return true;
  // A phone asked to show the desktop site hides its name, not its size.
  return side < 480 && touch > 0 && !/Windows|CrOS/.test(ua);
}
export const isPhone = () => !app && phoneLike({
  long: Math.max(window.screen?.width || 0, window.screen?.height || 0),
  side: Math.min(window.screen?.width || 0, window.screen?.height || 0),
  ua: navigator.userAgent, mobile: navigator.userAgentData?.mobile, touch: navigator.maxTouchPoints,
});
// Follows a foldable as it opens and closes.
export function usePhone() {
  const [phone, setPhone] = useState(isPhone);
  useEffect(() => {
    const on = () => setPhone(isPhone());
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return phone;
}
export const phoneMayOpen = (path) => /^\/(live|checkin|admin)(\/|$)/.test(path) && !/\/share$/.test(path);
