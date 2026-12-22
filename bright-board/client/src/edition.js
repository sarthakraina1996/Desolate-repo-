// Which build this is.
//   server   the full app, answered by a Bright Board server
//   Claude   a page inside claude.ai: boards in its private storage, answers from Claude
//   device   no server and no account: the Android app before it is connected, and "Use this
//            computer without an account" on Windows. Everything stays on the device.
export const CLAUDE = typeof __CLAUDE__ !== 'undefined' && __CLAUDE__;
export const DEVICE = typeof __DEVICE__ !== 'undefined' && __DEVICE__;
// No server behind it: live classes, attendance, people and drives are left out.
export const ALONE = CLAUDE || DEVICE;
// What people call the place a synced board is kept.
export const STORE = CLAUDE ? 'Claude' : 'the server';
