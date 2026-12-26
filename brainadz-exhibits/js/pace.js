// The pace of the scroll story. Steps where a lot moves get more scrolling and a speed limit,
// so that one quick swipe still shows the machine at work and the truck being loaded.
export const TOTAL = 13.2; // the length of the story

// [place in the story, extra scrolling, fastest play in story lengths per second]; in between they blend
const KEYS = [
  [0, 0, 1.9],
  [5.25, 0, 1.6],
  [5.6, 0.9, 0.42], // the camera goes to the machine
  [6.0, 1.1, 0.34],
  [6.6, 1.1, 0.34], // it cuts, the letters come out
  [6.85, 0.9, 0.42],
  [7.3, 0.4, 0.6], // back to the stall
  [7.95, 0.3, 0.6],
  [8.2, 1.2, 0.32], // the crates go in, the curtain is drawn
  [8.95, 1.2, 0.32],
  [9.05, 2.4, 0.2], // the truck pulls away
  [9.27, 2.4, 0.2],
  [9.5, 0.8, 0.42],
  [9.9, 0, 1],
  [10.4, 0, 1.6],
  [TOTAL, 0, 1.9],
];
const at = (p, j) => {
  let i = 0;
  while (i < KEYS.length - 2 && p > KEYS[i + 1][0]) i++;
  const [a, b] = [KEYS[i], KEYS[i + 1]];
  let u = Math.min(1, Math.max(0, (p - a[0]) / (b[0] - a[0])));
  u = u * u * (3 - 2 * u);
  return a[j] + (b[j] - a[j]) * u;
};

// how many screens of scrolling lead to each place in the story
const N = 1320;
const far = new Float64Array(N + 1);
for (let i = 1; i <= N; i++) far[i] = far[i - 1] + (1 + at(((i - 0.5) / N) * TOTAL, 1)) * (TOTAL / N);
export const SCREENS = far[N];
export function toScroll(p) {
  const x = (Math.min(TOTAL, Math.max(0, p)) / TOTAL) * N;
  const i = Math.min(N - 1, Math.floor(x));
  return far[i] + (far[i + 1] - far[i]) * (x - i);
}
export function toStory(s) {
  if (s <= 0) return 0;
  if (s >= SCREENS) return TOTAL;
  let [a, b] = [0, N];
  while (b - a > 1) {
    const m = (a + b) >> 1;
    if (far[m] <= s) a = m;
    else b = m;
  }
  return ((a + (s - far[a]) / (far[b] - far[a])) / N) * TOTAL;
}

// follows the scroll like a weight on a spring: it starts and stops gently and never rushes
export function follower(p) {
  let speed = 0;
  return {
    get p() {
      return p;
    },
    jump(to) {
      (p = to), (speed = 0);
    },
    step(to, dt) {
      const gap = p - to;
      // whoever scrolls on is not held back: the further behind, the faster it catches up
      const cap = at(p, 2) + 4.5 * Math.max(0, Math.abs(gap) - 0.75);
      const w = 8;
      const reach = (2 * cap) / w;
      const d = Math.min(reach, Math.max(-reach, gap));
      const e = Math.exp(-w * dt);
      const v = (speed + w * d) * dt;
      p = p - d + (d + v) * e;
      speed = (speed - w * v) * e;
      if (Math.abs(p - to) < 0.0004 && Math.abs(speed) < 0.001) (p = to), (speed = 0);
      return p;
    },
  };
}
