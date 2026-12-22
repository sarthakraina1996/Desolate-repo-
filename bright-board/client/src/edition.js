// Which build this is. The Claude edition runs as a page inside claude.ai with no Bright Board
// server: what needs that server (live classes, attendance, people, drives) is left out of it,
// boards are kept in the page's private storage, and Astra's answers come from Claude.
export const CLAUDE = typeof __CLAUDE__ !== 'undefined' && __CLAUDE__;
// What people call the place a synced board is kept.
export const STORE = CLAUDE ? 'Claude' : 'the server';
