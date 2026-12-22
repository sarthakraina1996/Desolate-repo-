# Accessibility

What Bright Board does for people who use a keyboard, a screen reader, larger text, a contrast theme
or a big touch panel, how it is checked, and what has not been checked.

## What it does

- **Everything works from the keyboard**, the board included. Tab reaches the board. `N` and
  `Shift N` step through what is on the page and read each item out. Arrows move the chosen item or
  the page, `+` and `−` resize or zoom, `Enter` writes, edits or places a shape, `Delete` removes,
  `Escape` closes the top layer. Press `?` on a board for the whole list.
- **The BR button** opens with `Enter`, moves with the arrows and goes back to its corner with `Home`.
- **Screen readers** get a heading, a main area and names for every control on every screen. Typed
  text, notes, tables, shapes and maths are described. Handwriting is announced as
  "handwriting or drawing": it is not read as words unless it has been turned into text.
- **Touch targets** are at least 48 logical pixels wherever a finger or a pen can be used. A control
  that looks smaller, such as a colour, answers to presses 48 pixels across.
- **Contrast** of text is at least 4.5 to 1. Windows contrast themes and "increase contrast" are
  followed. Ink and colour choices keep their real colours in both.
- **Reduced motion** turns off movement and fades.
- **Text at 200%** and small windows keep every control within reach.

## How it is checked

```bash
npm run e2e:access
```

This runs every browser suite with axe-core (WCAG 2.2 A and AA, and its good-practice rules)
looking at each screen, dialog and state the suites open, and measures every control on a touch
screen. It fails if any rule is broken. `e2e/m5-keyboard.js` goes from an invitation to a saved and
reopened board with the keyboard alone.

Last run, 2026-12-22: 323 states, 0 rules broken.

## Not checked

- No person who relies on assistive technology has tried it, and it has not been run with NVDA,
  JAWS, Narrator, VoiceOver or TalkBack. Automatic checks find only part of what matters, so this is
  not a claim of WCAG conformance.
- Freehand drawing needs a pointer. By keyboard, use text, shapes, templates and maths.
- Rotating a 3D model freely needs a pointer; the set views (front, top, side) work by keyboard.
- Pages inside an imported PDF, picture or slide are as accessible as the file. Text recognition can
  turn scanned pages into text.
