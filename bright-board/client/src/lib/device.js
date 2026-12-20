// A random per-browser device ID (not a fingerprint), used to scope display profiles, the BR
// launcher position and device revocation.
const KEY = 'bb.device';

export function deviceId() {
  let id = localStorage.getItem(KEY);
  if (!id || !/^[A-Za-z0-9_-]{16,64}$/.test(id)) {
    const bytes = crypto.getRandomValues(new Uint8Array(18));
    id = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    localStorage.setItem(KEY, id);
  }
  return id;
}

// What this display reports. Physical size is never guessed from pixels; the person confirms it.
export function displaySnapshot() {
  const dpr = window.devicePixelRatio || 1;
  return {
    screenWidth: Math.round(screen.width * dpr),
    screenHeight: Math.round(screen.height * dpr),
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
    dpr: Math.round(dpr * 100) / 100,
    orientation: window.innerWidth >= window.innerHeight ? 'landscape' : 'portrait',
    touchPoints: navigator.maxTouchPoints || 0,
    finePointer: matchMedia('(pointer: fine)').matches,
  };
}

// Display profiles are saved per device and display, so a laptop and a 96-inch panel used by
// the same person each keep their own layout and scale.
export function displayKey() {
  const s = displaySnapshot();
  return `${deviceId().slice(0, 16)}:${s.screenWidth}x${s.screenHeight}`;
}
