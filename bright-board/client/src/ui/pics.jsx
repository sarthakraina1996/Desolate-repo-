// The picture icons: what a tool is, in colour, with one short movement of its own when it is pointed
// at, touched or chosen (styles/pics.css). Drawn for Bright Board on a 48-unit grid. Small controls such as
// close, back and the arrows keep the line icons of icons.jsx, and so does any name without a picture.
import { createElement } from 'react';
import { Icon } from './icons.jsx';

// Colours: n navy, b blue, s sky, p pale, r red, c coral, y yellow, o orange, h honey, g green, m mint,
// l lilac, v pale lilac, w white, k the dark of a detail on yellow or white, and i for the ink in the hand. pics.css sets them, also for a dark board.
const ink = (c) => (c === 'i' ? 'var(--ink-now, var(--p-r))' : `var(--p-${c})`);
const P = (c, d) => <path fill={ink(c)} d={d} />;
const S = (c, d, w = 3) => <path fill="none" stroke={ink(c)} strokeWidth={w} d={d} />;
const D = (c, d, w = 3) => <path fill="none" stroke={ink(c)} strokeWidth={w} d={d} pathLength="1" className="mv mv-draw" />; // drawn as one watches
const R = (c, x, y, w, h, r = 3) => <rect fill={ink(c)} x={x} y={y} width={w} height={h} rx={r} />;
const C = (c, x, y, r) => <circle fill={ink(c)} cx={x} cy={y} r={r} />;
const T = (transform, ...kids) => createElement('g', { transform }, ...kids);
// A part that moves: how, in which turn, and round which point (its own middle if none is given).
const G = (how, turn, ...kids) => {
  const at = Array.isArray(turn) ? turn : null;
  return createElement('g', { className: `mv mv-${how}`, style: { ...(at ? { transformBox: 'view-box', transformOrigin: `${at[0]}px ${at[1]}px` } : {}), ...(!at && turn ? { '--turn': turn } : {}) } }, ...kids);
};
const star = (x, y, R1, r1, n = 5) => 'M' + Array.from({ length: n * 2 }, (_, i) => { const a = (i * Math.PI) / n - Math.PI / 2, q = i % 2 ? r1 : R1; return `${(x + q * Math.cos(a)).toFixed(1)} ${(y + q * Math.sin(a)).toFixed(1)}`; }).join('L') + 'z';
const person = (c, x, y, s = 1) => T(`translate(${x} ${y}) scale(${s})`, C(c, 0, 0, 6), P(c, 'M-10 21v-3.500a10 10 0 0 1 20 0V21a2 2 0 0 1-2 2H-8a2 2 0 0 1-2-2z'));
const spark = (c, x, y, s) => P(c, `M${x} ${y - s}q${s * 0.18} ${s * 0.82} ${s} ${s}q${-s * 0.82} ${s * 0.18} ${-s} ${s}q${-s * 0.18} ${-s * 0.82} ${-s} ${-s}q${s * 0.82} ${-s * 0.18} ${s} ${-s}z`);
const pencil = (c, tip) => [R(c, 19, 2, 10, 24, 0), R('r', 19, 0, 10, 6, 2.5), R('s', 19, 5, 10, 3.5, 0), P('h', 'M19 26h10l-5 11z'), P(tip, 'M21.700 32h4.600L24 37z')];
const plus = (x, y) => G('pop', 1, C('r', x, y, 9), S('w', `M${x} ${y - 4.5}v9M${x - 4.5} ${y}h9`, 3));
const tile = (c, x, y, w, mark, turn) => G('pop', turn, R(c, x, y, w, w, w * 0.27), mark);

const PICS = {
  // Writing
  pen: [D('i', 'M7 42q5-6 10 0t10 0 10 0', 3.5), G('write', 0, T('rotate(38 24 20) translate(5 -2)', ...pencil('n', 'i')))],
  highlight: [D('y', 'M7 41h32', 6), G('write', 0, T('rotate(38 24 20) translate(4 -2)', R('y', 16, 0, 16, 20, 4), R('o', 16, 5, 16, 4, 0), P('n', 'M18 20h12l-2 6h-8z'), P('o', 'M20 26h8v4l-8 5z')))],
  eraser: [S('s', 'M9 42h30', 3), G('rub', 0, T('rotate(-35 24 22)', R('c', 6, 13, 36, 17, 5), P('n', 'M20 13h17a5 5 0 0 1 5 5v7a5 5 0 0 1-5 5H20z'), R('w', 24, 13, 4, 17, 0)))],
  shapes: [G('pop', 0, C('r', 14, 14, 10)), G('pop', 1, P('y', 'M35 5.500 44.500 22a1.500 1.500 0 0 1-1.300 2.200H24.800a1.500 1.500 0 0 1-1.300-2.200L33 5.500a1.200 1.200 0 0 1 2 0z')), G('pop', 2, R('b', 5, 27, 18, 17, 4)), G('pop', 3, P('g', 'M31 27h7l6 8.500-6 8.500h-7l-6-8.500z'))],
  text: [P('n', 'M7 7h27a1.500 1.500 0 0 1 1.500 1.500V17h-6v-3.500h-5.700V35h4.700v6H12.500v-6h4.700V13.500h-5.700V17h-6V8.500A1.500 1.500 0 0 1 7 7z'), G('blink', 0, S('r', 'M41 13v24M38 11.500h6M38 38.500h6', 3))],
  select: [<rect key="d" x="6" y="6" width="28" height="28" rx="4" fill="var(--p-p)" stroke="var(--p-b)" strokeWidth="3" strokeDasharray="5 5" />, G('point', 0, <path fill="var(--p-n)" stroke="var(--p-w)" strokeWidth="2.500" d="M20 19 43.500 28l-9.500 4-4 10z" />)],
  undo: [G('back', 0, S('n', 'M16 9 7 18l9 9M8 18h19a10.500 10.500 0 0 1 0 21H18', 5))],
  redo: [G('forth', 0, S('n', 'm32 9 9 9-9 9M40 18H21a10.500 10.500 0 0 0 0 21h9', 5))],
  laser: [G('blink', 0, C('c', 13, 13, 6), S('c', 'M13 1.500v3M1.500 13h3M5 5l2 2M21 5l-2 2M5 21l2-2', 2.5)), C('r', 13, 13, 3.5), G('write', 0, T('rotate(-45 32 32)', R('n', 25, 19, 14, 27, 5), P('b', 'M28 12h8l3 8H25z'), C('r', 32, 28, 3)))],
  pan: [G('wave', [24, 42], S('y', 'M17 25V12M23 23V8M29 23V10M35 26V16', 5.6), P('y', 'M14.200 22h23.600v7.500C37.800 37 33 41.500 26 41.500c-6 0-9-3-11.500-6.500l-6.300-8.700c-2-3 1.500-6 4.200-3.800l1.800 1.600z'), R('b', 17, 39, 17, 6, 2))],
  palette: [P('v', 'M24 4C12 4 3 12.500 3 24s9 20 20 20c4.500 0 5.500-3.300 4.500-6.300S28.700 32 32 32h5.500C42.500 32 45 28.500 45 23 45 12 36 4 24 4z'), G('pop', 0, C('r', 12.5, 25, 4)), G('pop', 1, C('y', 18, 14, 4)), G('pop', 2, C('g', 30, 12.5, 4)), G('pop', 3, C('b', 37.5, 21.5, 4))],
  together: [D('r', 'M4 42q4-5 8 0t8 0', 3), D('b', 'M27 42q4-5 8 0t8 0', 3), G('write', 0, T('translate(-1 5) scale(.82) rotate(20 24 20) translate(-7 0)', ...pencil('r', 'r'))), G('write', 1, T('translate(20 5) scale(.82) rotate(20 24 20) translate(-4 0)', ...pencil('b', 'b')))],

  // Bringing things in
  insert: [R('s', 3, 6, 35, 31, 6), G('rise', 0, C('y', 14, 16, 4.5)), P('g', 'M6 34.500 15.500 23a1.500 1.500 0 0 1 2.300 0l5.200 6 4-4.200a1.500 1.500 0 0 1 2.200 0l6.300 7.700a1.500 1.500 0 0 1-1 2.500H7a1 1 0 0 1-1-.5z'), plus(37, 36)],
  files: [P('o', 'M4 13a4 4 0 0 1 4-4h10l5 5h17a4 4 0 0 1 4 4v18H4z'), G('hop', 0, R('w', 10, 11, 28, 24, 3), S('b', 'M16 18h16M16 24h10', 3)), P('y', 'M4 24a2 2 0 0 1 2-2h36a2 2 0 0 1 2 2v14a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z')],
  image: [R('n', 3, 7, 42, 34, 6), R('s', 7, 11, 34, 26, 3), G('rise', 0, C('y', 31, 19, 4.5)), P('g', 'M7 34 17 22.500a2 2 0 0 1 3 0l7 8 3.500-3.500a2 2 0 0 1 3 0L41 34a3 3 0 0 1-3 3H10a3 3 0 0 1-3-3z')],
  template: [R('n', 4, 5, 40, 38, 6), G('pop', 0, R('w', 9, 10, 30, 9, 2.5)), G('pop', 1, R('y', 9, 23, 13, 15, 2.5)), G('pop', 2, R('c', 26, 23, 13, 15, 2.5))],
  sticky: [P('y', 'M9 5h30a4 4 0 0 1 4 4v21L30 43H9a4 4 0 0 1-4-4V9a4 4 0 0 1 4-4z'), G('curl', [30, 43], P('o', 'M30 43V33a3 3 0 0 1 3-3h10z')), D('k', 'M13 16h22M13 25h13', 3.2)],
  search: [G('look', 0, S('r', 'm31 31 10.500 10.500', 7), C('n', 20, 20, 16), C('s', 20, 20, 11), S('w', 'M13.500 19a7 7 0 0 1 5.500-5.700', 3))],
  cut: [G('snipa', [24, 26], S('n', 'M33 5 18.500 32', 5), <circle key="a" cx="14" cy="37" r="6" fill="none" stroke="var(--p-r)" strokeWidth="4.500" />), G('snipb', [24, 26], S('b', 'M15 5l14.500 27', 5), <circle key="b" cx="34" cy="37" r="6" fill="none" stroke="var(--p-r)" strokeWidth="4.500" />), C('w', 24, 22, 1.8)],
  mic: [S('n', 'M9.500 21v2a14.500 14.500 0 0 0 29 0v-2M24 38v5M16 43.500h16', 4), G('hop', 0, R('r', 16, 3, 16, 28, 8), S('w', 'M22 11h4M22 17h4', 3))],
  board: [S('n', 'M24 4v4M15 36l-5 8M33 36l5 8', 4), R('n', 3, 7, 42, 31, 5), R('w', 7, 11, 34, 23, 2), D('r', 'M13 26c4-12 8-10 10-3s7 3 12-6', 3.4)],

  // Maths
  maths: [tile('b', 4, 4, 18.5, S('w', 'M13.200 8.500v9.500M8.500 13.250h9.500', 3.4), 0), tile('r', 25.5, 4, 18.5, S('w', 'M30 13.250h9.500', 3.4), 1), tile('y', 4, 25.5, 18.5, S('k', 'm9.800 31.300 7 7M16.800 31.300l-7 7', 3.4), 2), tile('g', 25.5, 25.5, 18.5, S('w', 'M30 32h9.500M30 37.500h9.500', 3.4), 3)],
  blocks: [R('b', 4, 25, 19, 18, 4), R('g', 25, 25, 19, 18, 4), C('w', 10, 34, 2.6), C('w', 17, 34, 2.6), C('w', 34.5, 30.3, 2.4), C('w', 31, 37, 2.4), C('w', 38, 37, 2.4), G('hop', 0, R('y', 14.5, 5, 19, 18, 4), C('k', 24, 14, 3))],
  calculator: [R('n', 8, 3, 32, 42, 6), R('m', 13, 8, 22, 9, 2.5), S('n', 'M27 12.500h4', 2.8), ...[[16, 24, 'w'], [24, 24, 'w'], [32, 24, 'y'], [16, 31, 'w'], [24, 31, 'w'], [32, 31, 'y'], [16, 38, 'w'], [24, 38, 'w'], [32, 38, 'r']].map(([x, y, c], i) => G('pop', i % 4, C(c, x, y, 2.9)))],
  equation: [R('p', 2, 9, 44, 30, 7), S('n', 'm9 19 10.500 12M19.500 19 9 31', 4), G('hop', 0, S('r', 'M24 15a2.800 2.800 0 1 1 5 1.700L24 22h5.700', 2.8)), S('b', 'M33 23h7M33 29h7', 3.4)],
  graph: [R('p', 3, 3, 42, 42, 8), S('n', 'M11 9v28h28', 4), D('r', 'M11.500 32C20 32 19 15 27 15c5 0 5 7 11 3', 4), G('pop', 2, C('y', 27, 15, 4.2))],
  ruler: [G('forth', 0, T('rotate(-45 24 24)', R('y', -1, 15, 50, 18, 3.5), S('k', 'M7 15.500V24M14 15.500v5M21 15.500V24M28 15.500v5M35 15.500V24M42 15.500v5', 2.6)))],
  protractor: [P('s', 'M3 35a21 21 0 0 1 42 0z'), P('w', 'M15 35a9 9 0 0 1 18 0z'), S('n', 'M9 26.500l3 1.700M15.500 19.500l1.700 3M24 17v3.500M32.500 19.500l-1.700 3M39 26.500l-3 1.700', 2.4), R('b', 3, 34, 42, 7, 2.5), G('sweep', [24, 37], S('r', 'M24 37 35.500 16', 3.4)), C('n', 24, 37, 2.8)],
  compass: [D('r', 'M8 42.500c10 3 24 1 32-7', 3), G('sweep', [12, 38], S('n', 'M24 11 12.500 37', 5), S('b', 'm24 11 10 20', 5), P('y', 'm31.500 29.500 5-2.300 3.500 9.500-4.500 0z'), S('s', 'M18.500 24.500h11', 3), C('r', 24, 10, 6))],

  // Science
  flask: [<path key="f" fill="var(--p-p)" stroke="var(--p-n)" strokeWidth="3.400" d="M18 7v11L6.800 38A4.200 4.200 0 0 0 10.500 44.200h27a4.200 4.200 0 0 0 3.700-6.200L30 18V7" />, P('g', 'M15.300 27h17.400l6 11.200a2.700 2.700 0 0 1-2.400 4H11.700a2.700 2.700 0 0 1-2.400-4z'), R('n', 14.5, 3.5, 19, 5.5, 2.7), G('rise', 0, C('w', 20, 36, 2.8)), G('rise', 1, C('w', 28, 33.5, 2.2)), G('rise', 2, C('y', 24, 21.5, 2.2))],
  magnet: [G('blink', 0, S('y', 'M24 3v7M15.500 4l2.500 6M32.500 4 30 10', 3)), G('shake', 0, <path key="m" fill="none" stroke="var(--p-r)" strokeWidth="11" strokeLinecap="butt" d="M11.500 21v6a12.500 12.500 0 0 0 25 0v-6" />, R('s', 6, 13, 11, 9.500, 1.5), R('s', 31, 13, 11, 9.500, 1.5))],
  leaf: [S('n', 'm5 44 8-9', 4.4), G('wave', [10, 40], P('g', 'M9.500 36C1 15 18 3 42.500 4.500 45 27 34 45 9.500 36z'), S('w', 'M12 35C18 25 25 18 34 13M20 25.500l-1-9M26.500 19.500l10 .8M19.500 26.500l11 1.800', 2.6))],
  elements: [...[[4, 6, 'r'], [35.5, 6, 'l'], [4, 17, 'r'], [14.5, 17, 'y'], [25, 17, 'g'], [35.5, 17, 'l'], [4, 28, 'r'], [14.5, 28, 'y'], [25, 28, 'b'], [35.5, 28, 'b']].map(([x, y, c], i) => G('pop', i % 4, R(c, x, y, 8.8, 9, 2.2))), R('n', 14.5, 39, 19.3, 4.5, 2)],
  model: [G('sway', 0, <g key="c" strokeWidth="2" strokeLinejoin="round"><path fill="var(--p-s)" stroke="var(--p-s)" d="M24 4 42 14 24 24 6 14z" /><path fill="var(--p-b)" stroke="var(--p-b)" d="m6 16 17 9.500V44L6 34.500z" /><path fill="var(--p-n)" stroke="var(--p-n)" d="M42 16 25 25.500V44l17-9.500z" /></g>)],

  // For the room
  activities: [G('sway', 0, P('y', star(24, 25, 20, 9.5)), C('k', 19, 24, 2), C('k', 29, 24, 2), S('k', 'M19.500 29.500q4.500 4 9 0', 2.6)), G('pop', 1, C('r', 41, 8, 4)), G('pop', 2, C('b', 7, 9, 3.4))],
  pickName: [G('spin', [24, 27], P('b', 'M24 27V9a18 18 0 0 1 18 18z'), P('y', 'M24 27h18a18 18 0 0 1-18 18z'), P('r', 'M24 27v18A18 18 0 0 1 6 27z'), P('g', 'M24 27H6A18 18 0 0 1 24 9z')), C('w', 24, 27, 5), P('n', 'M18.500 2h11a1.500 1.500 0 0 1 1.300 2.300l-5.500 9a1.500 1.500 0 0 1-2.600 0l-5.500-9A1.500 1.500 0 0 1 18.500 2z')],
  users: [G('hop', 0, person('b', 12, 14, 0.9)), G('hop', 1, person('g', 36, 14, 0.9)), G('hop', 2, <g key="o" stroke="var(--pic-gap, #fff)" strokeWidth="3" paintOrder="stroke">{person('r', 24, 20, 1)}</g>)],
  game: [G('sway', 0, R('n', 2, 11, 44, 27, 13), S('w', 'M14.500 19v11M9 24.500h11', 4), G('pop', 1, C('y', 32, 28.5, 3.4)), G('pop', 2, C('r', 38, 21, 3.4)))],
  timer: [R('r', 19, 1.5, 10, 6.5, 2.5), S('n', 'm37 10 3.500 3.500', 4), C('n', 24, 27, 18), C('w', 24, 27, 13.5), P('h', 'M24 27V13.500A13.500 13.500 0 0 1 37.500 27z'), G('spin', [24, 27], S('r', 'M24 27v-9', 3.6)), C('k', 24, 27, 2.6)],
  signs: [R('n', 13, 2, 22, 44, 8), G('blink', 0, C('r', 24, 11.5, 5.2)), G('blink', 1, C('y', 24, 24, 5.2)), G('blink', 2, C('g', 24, 36.5, 5.2))],
  sound: [P('n', 'M5 17h8L24.500 7.500A1.500 1.500 0 0 1 27 8.600v30.800a1.500 1.500 0 0 1-2.500 1.100L13 31H5a2 2 0 0 1-2-2V19a2 2 0 0 1 2-2z'), G('blink', 0, S('r', 'M33 17.500a9.500 9.500 0 0 1 0 13', 4)), G('blink', 1, S('y', 'M38.500 11a18 18 0 0 1 0 26', 4))],
  trophy: [S('o', 'M13 10H5.500C5.500 19 9 23 15 23M35 10h7.500C42.500 19 39 23 33 23', 4), R('o', 21, 28, 6, 9, 0), R('n', 12, 36, 24, 8, 3), G('hop', 0, P('y', 'M12 4h24v15a12 12 0 0 1-24 0z'), P('w', star(24, 15.5, 6.5, 2.8)))],
  dice: [G('roll', 0, T('rotate(12 34 15)', R('b', 24, 4, 20, 20, 5), C('w', 29.5, 9.5, 2), C('w', 38.5, 18.5, 2), C('w', 34, 14, 2))), G('roll', 1, T('rotate(-10 18 29)', <rect key="r" x="4" y="15" width="28" height="28" rx="7" fill="var(--p-r)" stroke="var(--pic-gap, #fff)" strokeWidth="2.500" />, ...[[11.5, 22.5], [24.5, 22.5], [18, 29], [11.5, 35.5], [24.5, 35.5]].map(([x, y]) => C('w', x, y, 2.6))))],

  // The class
  education: [P('b', 'M11 21v12c0 6 26 6 26 0V21l-13 7z'), P('n', 'M22.700 7.600 3.500 16.500a1.500 1.500 0 0 0 0 2.700l19.200 9a3 3 0 0 0 2.600 0l19.200-9a1.500 1.500 0 0 0 0-2.700L25.300 7.600a3 3 0 0 0-2.600 0z'), G('sweep', [41.5, 18], S('y', 'M41.500 18v14', 3), C('y', 41.5, 34, 3.6))],
  corporate: [S('n', 'M16.500 14V9.500A2.500 2.500 0 0 1 19 7h10a2.500 2.500 0 0 1 2.500 2.500V14', 4), R('b', 3, 13, 42, 29, 6), P('n', 'M3 24h42v4H3z'), G('pop', 0, R('y', 19, 21, 10, 10, 2.5))],
  plan: [R('p', 4, 7, 40, 37, 6), P('r', 'M4 18v-5a6 6 0 0 1 6-6h28a6 6 0 0 1 6 6v5z'), S('n', 'M14.500 3.500v8M33.500 3.500v8', 4), G('pop', 0, C('g', 13, 26, 3)), D('n', 'M20.500 26h16', 3.2), G('pop', 1, C('y', 13, 35.5, 3)), D('n', 'M20.500 35.500h10', 3.2)],
  quiz: [G('sway', 0, R('l', 4, 4, 40, 40, 11), S('w', 'M17.500 18.500a6.500 6.500 0 1 1 9.800 5.600c-2.200 1.300-3.300 2.400-3.300 5', 4.6), C('w', 24, 35.8, 3))],
  vote: [G('drop', 0, R('m', 12, 3, 24, 28, 3), S('g', 'm18.500 14 4 4 7-8', 3.8)), R('n', 3, 24, 42, 20, 5), S('s', 'M12 30h24', 3)],
  rollcall: [R('b', 7, 6, 34, 39, 6), R('w', 11.5, 11, 25, 29.5, 2.5), R('y', 16.5, 2.5, 15, 9.5, 3.5), D('g', 'm15.500 21 2.500 2.700 4-5', 3), S('s', 'M26.500 21.500h6', 3), D('g', 'm15.500 32 2.500 2.700 4-5', 3), S('s', 'M26.500 32.500h6', 3)],
  chat: [P('b', 'M10 5h20a7 7 0 0 1 7 7v8a7 7 0 0 1-7 7H18l-7 7a1.200 1.200 0 0 1-2-.8V27a7 7 0 0 1-6-7v-8a7 7 0 0 1 7-7z'), ...[12, 20, 28].map((x, i) => G('hop', i, C('w', x, 16, 2.3))), G('pop', 2, <path key="y" fill="var(--p-y)" stroke="var(--pic-gap, #fff)" strokeWidth="2.500" d="M27 23h12a6 6 0 0 1 6 6v5a6 6 0 0 1-4 5.700V44l-5-4h-9a6 6 0 0 1-6-6v-5a6 6 0 0 1 6-6z" />)],
  ask: [G('sway', 0, P('y', 'M12 4h24a8 8 0 0 1 8 8v15a8 8 0 0 1-8 8H24l-9.500 8.700a1.200 1.200 0 0 1-2-.9V35H12a8 8 0 0 1-8-8V12a8 8 0 0 1 8-8z'), S('k', 'M19 14.500a5 5 0 1 1 7.500 4.300c-1.700 1-2.500 1.800-2.500 3.700', 4), C('k', 24, 28.8, 2.5))],
  decision: [G('pop', 0, <path key="d" fill="var(--p-g)" stroke="var(--p-g)" strokeWidth="5" d="M24 6 42 24 24 42 6 24z" />), D('w', 'm15.500 24.500 6 6L33 18.500', 4.8)],
  homework: [R('g', 6, 4, 31, 40, 5), P('n', 'M11 4h3v40h-3a5 5 0 0 1-5-5V9a5 5 0 0 1 5-5z'), R('w', 18.5, 10.5, 14, 9, 2), G('write', 0, <g key="p" stroke="var(--pic-gap, #fff)" strokeWidth="2" paintOrder="stroke">{T('translate(17 15) scale(.82) rotate(38 24 20) translate(2 0)', ...pencil('y', 'n'))}</g>)],
  tasks: [R('p', 4, 4, 40, 40, 7), ...[['g', 10], ['b', 20.5], ['y', 31]].map(([c, y], i) => createElement('g', {}, R(c, 9.5, y, 8.5, 8.5, 2.5), G('pop', i, S(c === 'y' ? 'k' : 'w', `m11.800 ${y + 4.4} 1.500 1.600 2.600-3.200`, 2)), S('n', `M23 ${y + 4.3}h${[15, 11, 13][i]}`, 3)))],
  studio: [R('n', 2, 11, 31, 27, 7), P('b', 'M35 21.500 43.800 15a1.400 1.400 0 0 1 2.200 1.100v16.800a1.400 1.400 0 0 1-2.200 1.100L35 27.500z'), C('s', 16, 25.500, 7.5), C('w', 13.5, 23, 2), G('blink', 0, C('r', 27, 17, 2.8))],
  live: [G('blink', 1, S('b', 'M10.500 10.500a19 19 0 0 0 0 27M37.500 10.500a19 19 0 0 1 0 27', 4)), G('blink', 0, S('n', 'M16.500 16.500a10.600 10.600 0 0 0 0 15M31.500 16.500a10.600 10.600 0 0 1 0 15', 4)), G('pop', 0, C('r', 24, 24, 5))],

  // The board itself
  layers: [G('fana', 0, P('n', 'M22.600 22.700 4.800 32.100a1 1 0 0 0 0 1.800l17.800 9.400a3 3 0 0 0 2.800 0l17.800-9.400a1 1 0 0 0 0-1.800l-17.800-9.400a3 3 0 0 0-2.800 0z')), G('fanb', 0, P('b', 'M22.600 13.700 4.800 23.100a1 1 0 0 0 0 1.800l17.800 9.400a3 3 0 0 0 2.800 0l17.800-9.400a1 1 0 0 0 0-1.800l-17.800-9.400a3 3 0 0 0-2.800 0z')), G('fanc', 0, P('y', 'M22.600 4.700 4.800 14.100a1 1 0 0 0 0 1.800l17.800 9.400a3 3 0 0 0 2.800 0l17.800-9.400a1 1 0 0 0 0-1.800L25.400 4.700a3 3 0 0 0-2.800 0z'))],
  plus: [P('s', 'M10 3h18l10 10v26a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5V8a5 5 0 0 1 5-5z'), P('b', 'M28 3l10 10h-7a3 3 0 0 1-3-3z'), plus(36, 36)],
  paper: [R('p', 4, 4, 40, 40, 6), S('b', 'M4 17.300h40M4 30.600h40M17.300 4v40M30.600 4v40', 2), G('curl', [27, 44], P('y', 'M44 27v11a6 6 0 0 1-6 6H27l3-14z'))],
  split: [R('n', 2, 7, 44, 34, 6), G('back', 0, R('s', 6.5, 11.500, 15.500, 25, 2.5)), G('forth', 0, R('y', 26, 11.500, 15.500, 25, 2.5))],
  save: [P('b', 'M9 4h24l11 11v24a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V9a5 5 0 0 1 5-5z'), G('drop', 0, R('w', 13, 4, 18, 13, 2), R('n', 23, 6.5, 5, 8, 1)), R('p', 11, 25, 26, 19, 2.5), D('n', 'M17 32h14M17 38h9', 3)],
  share: [S('n', 'M13 24 34 12.500M13 24l21 11.500', 4), G('pop', 0, C('b', 12, 24, 8)), G('pop', 1, C('r', 36, 11.5, 7)), G('pop', 2, C('g', 36, 36.5, 7))],
  focus: [G('pop', 0, S('n', 'M5 15V9a4 4 0 0 1 4-4h6M33 5h6a4 4 0 0 1 4 4v6M43 33v6a4 4 0 0 1-4 4h-6M15 43H9a4 4 0 0 1-4-4v-6', 4.4)), R('y', 14, 16, 20, 16, 4)],
  restore: [S('n', 'M16 5v7a4 4 0 0 1-4 4H5M43 16h-7a4 4 0 0 1-4-4V5M32 43v-7a4 4 0 0 1 4-4h7M5 32h7a4 4 0 0 1 4 4v7', 4.4), C('r', 24, 24, 4)],
  sliders: [S('s', 'M6 11h36M6 24h36M6 37h36', 5), G('forth', 0, C('r', 16, 11, 6)), G('back', 1, C('b', 32, 24, 6)), G('forth', 2, C('y', 20, 37, 6))],
  keyboard: [R('n', 1.5, 9, 45, 30, 6), ...[[7, 14], [14.5, 14], [22, 14], [29.5, 14], [37, 14], [7, 21.500], [14.5, 21.500], [22, 21.500], [29.5, 21.500], [37, 21.500]].map(([x, y], i) => G('tap', i % 4, R(i === 9 ? 'r' : 'w', x, y, 4.8, 4.8, 1.3))), R('y', 14.5, 29.5, 19.8, 4.8, 1.5)],
  settings: [G('turn', 0, P('n', 'M20.500 3h7l1.300 5.300 3.600 1.500 4.700-2.800 5 5-2.900 4.600 1.500 3.700 5.300 1.200v7l-5.300 1.300-1.500 3.600 2.800 4.700-5 5-4.600-2.900-3.700 1.500L27.500 45h-7l-1.300-5.300-3.600-1.500-4.700 2.800-5-5 2.900-4.600-1.500-3.700L2 28.500v-7l5.300-1.300 1.500-3.600L6 11.900l5-5 4.600 2.900 3.700-1.500z')), C('s', 24, 24, 9), C('w', 24, 24, 4.5)],
  astra: [G('sway', 0, spark('b', 21, 26, 19)), G('pop', 1, spark('r', 39, 10, 8)), G('pop', 2, C('y', 38, 38, 3.4))],
  notes: [P('v', 'M11 3h18l11 11v26a5 5 0 0 1-5 5H11a5 5 0 0 1-5-5V8a5 5 0 0 1 5-5z'), P('l', 'M29 3l11 11h-8a3 3 0 0 1-3-3z'), D('n', 'M13.500 20h19M13.500 28h19M13.500 36h10', 3.4)],
  web: [C('s', 24, 24, 20.5), G('look', 0, P('g', 'M9 17c6-1 8 2 7 6s4 4 3 9-3 6-5 8A20.500 20.500 0 0 1 5 17zM27 5c-2 4 1 6 5 6s2 6 6 7 4 4 6.300 4A20.500 20.500 0 0 0 27 3.700zM30 27c4-2 9 0 10 3a20.500 20.500 0 0 1-8 11c-3-3 0-6-2-8s-2-4.500 0-6z')), <circle key="o" cx="24" cy="24" r="20.500" fill="none" stroke="var(--p-n)" strokeWidth="3.400" />],

  // Finding the way, and the parts of a lesson
  home: [P('b', 'M8 20h32v20a4 4 0 0 1-4 4H12a4 4 0 0 1-4-4z'), G('hop', 0, <path key="r" fill="var(--p-r)" stroke="var(--p-r)" strokeWidth="4" d="M24 6 5 21.500h38z" />), R('y', 19, 28, 10, 16, 2)],
  lesson: [P('b', 'M24 11C18 6.500 11 6 4.500 7.500A2 2 0 0 0 3 9.500v27a2 2 0 0 0 2.500 1.900C12 37 18 37.500 24 42z'), P('n', 'M24 11c6-4.500 13-5 19.500-3.500A2 2 0 0 1 45 9.500v27a2 2 0 0 1-2.500 1.900C36 37 30 37.500 24 42z'), D('w', 'M9 16q5-.8 9 1M9 24q5-.8 9 1', 3), G('drop', 0, P('y', 'M32 7h7v16l-3.500-3.500L32 23z'))],
  flag: [S('n', 'M10 4v40', 5), G('flutter', [12, 16], P('r', 'M12.500 6.500c9-5 14 4.500 27.500 0a1.500 1.500 0 0 1 2 1.400V25a2 2 0 0 1-1.300 1.900c-13 4.300-18.700-4.900-28.200 0z'))],
  clock: [C('n', 24, 24, 21), C('w', 24, 24, 16), G('spin', [24, 24], S('r', 'M24 24V13.500', 3.6)), S('k', 'M24 24l7.500 4.500', 4), C('k', 24, 24, 2.7)],
  history: [G('unwind', [25, 24], S('b', 'M8 15a19 19 0 1 1-1.500 14', 5), P('b', 'M4 4.500v13a1.500 1.500 0 0 0 1.500 1.500h13z')), S('n', 'M25 14v11l7.500 4', 4.4)],
  screen: [S('n', 'M24 35v8M14 44h20', 4), R('n', 2, 4, 44, 32, 6), R('w', 6.5, 8.5, 35, 23, 2), G('grow', 0, R('r', 12, 21, 5.5, 7, 1.3)), G('grow', 1, R('y', 21, 16, 5.5, 12, 1.3)), G('grow', 2, R('g', 30, 12, 5.5, 16, 1.3))],
  lock: [G('hop', 0, S('n', 'M14 23v-8a10 10 0 0 1 20 0v8', 5)), R('y', 7, 20, 34, 24, 6), C('k', 24, 30, 3.6), S('k', 'M24 31v5.500', 3.6)],
  boards: [R('s', 8, 3, 32, 10, 4), R('n', 3, 9, 42, 35, 6), R('w', 7.5, 13.5, 33, 26, 2.5), D('r', 'M13 31c3-11 8-10 9.500-3s6 3 12.500-7', 3.4)],
  shield: [P('b', 'M22.500 3.500 7.300 9A3.500 3.500 0 0 0 5 12.300V23c0 11 8 18 18.200 21.700a2 2 0 0 0 1.600 0C35 41 43 34 43 23V12.300A3.500 3.500 0 0 0 40.700 9L25.500 3.500a4 4 0 0 0-3 0z'), D('w', 'm15.500 24 6 6L33 18', 4.8)],
  user: [G('hop', 0, person('b', 24, 13, 1.35))],
  school: [G('flutter', [24, 5], P('r', 'M24 2h10l-3 3.500L34 9H24z')), S('n', 'M24 2v13', 3), R('s', 3, 25, 42, 19, 3), P('b', 'M12 44V22L24 12.500 36 22v22z'), C('w', 24, 24.5, 4), R('y', 20, 33, 8, 11, 1.5), R('n', 6, 31, 4, 6, 1), R('n', 38, 31, 4, 6, 1)],
  grid: [G('pop', 0, R('b', 5, 5, 17, 17, 5)), G('pop', 1, R('y', 26, 5, 17, 17, 5)), G('pop', 2, R('r', 5, 26, 17, 17, 5)), G('pop', 3, R('g', 26, 26, 17, 17, 5))],
  // Games
  table: [P('b', 'M3 24h19v16a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4z'), P('g', 'M26 24h19v16a4 4 0 0 1-4 4H30a4 4 0 0 1-4-4z'), G('drop', 0, R('y', 6.5, 6, 12, 12, 3)), G('drop', 1, R('r', 29.5, 6, 12, 12, 3))],
  link: [G('forth', 0, R('b', 3, 6, 18, 15, 4), R('b', 3, 28, 18, 15, 4)), G('back', 0, R('y', 27, 6, 18, 15, 4), R('y', 27, 28, 18, 15, 4)), D('r', 'M13 13.500h22M13 35.500h22', 3.4)],
  numbers: [...[['r', 3, 30], ['y', 17.5, 18], ['g', 32, 6]].map(([c, x, y], i) => G('grow', i, R(c, x, y, 13, 44 - y, 3))), S('w', 'M9.500 34.500V40', 3), S('k', 'M22.500 24h3v3.500h-3V31h3', 2.4), S('w', 'M37 12h3.200v7H37M37.500 15.500h2.700', 2.4)],
  gaps: [R('p', 3, 4, 42, 40, 7), S('n', 'M10 14h28M10 36h20M10 25h4M36 25h2', 3.6), <rect key="g" x="18" y="19.500" width="14" height="11" rx="3" fill="none" stroke="var(--p-b)" strokeWidth="2.200" strokeDasharray="3 3.600" />, G('drop', 0, R('y', 18, 19.5, 14, 11, 3))],
  cards: [T('rotate(-10 17 25)', R('n', 5, 9, 24, 32, 4.5), S('s', 'M12 18h10M12 25h10M12 32h6', 3)), G('sway', 0, T('rotate(9 32 24)', <rect key="c" x="20" y="7" width="24" height="33" rx="4.500" fill="var(--p-y)" stroke="var(--pic-gap, #fff)" strokeWidth="2.500" />, P('k', star(32, 23.5, 8, 3.6))))],
};
PICS.calendar = PICS.plan;
PICS.sessions = PICS.live;

export const hasPic = (name) => !!PICS[name];

export function Pic({ name, size = 28, className = '', style }) {
  if (!PICS[name]) return <Icon name={name} size={size} className={className} style={style} />;
  return createElement('svg', {
    className: `pic ${className}`, viewBox: '0 0 48 48', width: size, height: size, 'data-pic': name,
    strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, focusable: 'false', style,
  }, ...PICS[name]);
}
export const PIC_NAMES = Object.keys(PICS);

// A finger or pen that touches a tool sets its movement off too, once each time.
if (typeof document !== 'undefined') {
  document.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && matchMedia('(hover: hover)').matches) return; // pointing at it was enough
    const b = e.target.closest?.('button, [role="button"], a');
    if (!b?.querySelector('.pic')) return;
    delete b.dataset.tapped; void b.offsetWidth; b.dataset.tapped = '';
    setTimeout(() => { delete b.dataset.tapped; }, 1000);
  }, { capture: true, passive: true });
}
