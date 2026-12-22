// Outlined icon set from the Bright Board kit (Assets/Icons and UI-reference.html): 24-unit
// grid, 1.75 stroke, round joins, and one small detail drawn in var(--accent) (brand red by
// default, white on a blue tile). Icons marked "kit" are copied exactly; the rest are drawn in
// the same style for controls the kit does not cover.
const I = {
  // --- kit ---
  mail: ['M5 4h14q3 0 3 3v10q0 3-3 3H5q-3 0-3-3V7q0-3 3-3z', 'M3 7l9 7 9-7'],
  next: ['M4 12h16M14 6l6 6-6 6', ''],
  board: ['M3 4h18v13H3zM12 17v4m-4 0h8', 'M7 13l4-4 3 2 3-4'],
  split: ['M5 4h14q3 0 3 3v10q0 3-3 3H5q-3 0-3-3V7q0-3 3-3z', 'M12 4v16'],
  share: ['M4 11v7q0 3 3 3h10q3 0 3-3v-7', 'M12 15V2M7 7l5-5 5 5'],
  pen: ['M5 19l2-9 9-5 4 4-5 9-10 1 6-6 M15 5l3-3 5 5-3 3 M13 12a1 1 0 1 1-2 0 1 1 0 0 1 2 0', 'M3 22h12'],
  highlight: ['M5 15L16 3q1-1 2 0l3 3q1 1 0 2L10 20zM8 12l5 5M6 17l-3 4h5l1-2', 'M13 22h9'],
  eraser: ['M9 19l-5-5q-1-1 0-2l9-9q1-1 2 0l6 6q1 1 0 2l-8 8zM8 8l9 7', 'M5 22h13M20 18h1'],
  shapes: ['M13 11V4H3v10h7M21 15a6 6 0 1 1-12 0 6 6 0 1 1 12 0', 'M15 12v6m-3-3h6'],
  text: ['M3 8V4h15v4M10.5 4v16M7 20h7', 'M20 12v9m-2-9h4m-4 9h4'],
  paper: ['M6 2h9l4 4v14H6zM15 2v5h4M3 5v18h13', 'M9 11h7m-7 4h5'],
  rollcall: ['M14 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M2 21a8 7 0 0 1 11-6', 'M14 18l3 3 5-7'],
  chat: ['M6 4h12q4 0 4 4v6q0 4-4 4H9l-6 4 1-6q-2-1-2-4V8q0-4 4-4z', 'M7 9h10M7 13h6'],
  quiz: ['M8 5H5q-2 0-2 2v13q0 2 2 2h14q2 0 2-2V7q0-2-2-2h-3M8 3h8v4H8z', 'M9 12a3 2 0 1 1 4 2l-1 1v.4M12 18h.01'],
  studio: ['M5 5h9q2 0 2 2v10q0 2-2 2H5q-3 0-3-3V8q0-3 3-3zM16 10l6-4v12l-6-4', 'M12 12a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0'],
  astra: ['M10 3Q11 12 19 13Q11 14 10 22Q9 14 1 13Q9 12 10 3Z', 'M19 2v6M16 5h6'],
  files: ['M2 18V6q0-2 2-2h6l3 3h7q2 0 2 2v9q0 2-2 2H4q-2 0-2-2z', 'M8 14h8m-4-4v8'],
  save: ['M6 20a5 5 0 0 1-1-10 7 7 0 0 1 14-1 5.5 5.5 0 0 1-1 11', 'M12 21V11m-4 4 4-4 4 4'],
  data: ['M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2zM3 9h18M9 9v12M3 15h18', 'M6 6h3'],
  model: ['M12 2l10 5v10l-10 5-10-5V7zM2 7l10 5 10-5M12 12v10', 'M7 5l10 5v4'],
  image: ['M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2zM3 17l6-6 6 6 3-3 3 3', 'M17 8a2 2 0 1 1-4 0 2 2 0 1 1 4 0'],
  check: ['M4 12l5 5L20 6', ''],
  // --- same style, for controls the kit does not cover ---
  undo: ['M9 5L4 10l5 5M4 10h10q6 0 6 6v3', ''],
  keyboard: ['M4 6h16q2 0 2 2v8q0 2-2 2H4q-2 0-2-2V8q0-2 2-2zM6 10h.01M10 10h.01M14 10h.01M18 10h.01', 'M7 14h10'],
  redo: ['M15 5l5 5-5 5M20 10H10q-6 0-6 6v3', ''],
  prev: ['M15 5l-7 7 7 7', ''],
  chevronRight: ['M9 5l7 7-7 7', ''],
  down: ['M6 9l6 6 6-6', ''],
  plus: ['M12 4v16M4 12h16', ''],
  close: ['M6 6l12 12M18 6L6 18', ''],
  focus: ['M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6', ''],
  select: ['M5 3l6 17 2.5-7 7-2.5z', 'M15 15l5 5'],
  fit: ['M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5', 'M9 12h6'],
  book: ['M2 5q5-2 10 1v15q-5-3-10-1zM22 5q-5-2-10 1v15q5-3 10-1z', 'M15 10h4'],
  layers: ['M12 3l10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5', ''],
  laser: ['M4 20L14 10', 'M17 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M19 3l1-1M21 6h1M15 2V1'],
  timer: ['M12 22a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM9 2h6', 'M12 10v4l3 2'],
  tasks: ['M10 6h11M10 12h11M10 18h11', 'M3 6l1.5 1.5L7 5M3 12l1.5 1.5L7 11M3 18l1.5 1.5L7 17'],
  decision: ['M12 2l10 10-10 10L2 12z', 'M9 12l2 2 4-4'],
  notes: ['M5 2h14v20H5zM9 7h6M9 11h6', 'M9 15h3'],
  vote: ['M4 21v-8h4v8zM10 21V4h4v17zM16 21V9h4v12z', 'M3 21h18'],
  lesson: ['M4 4h16v13H4zM8 21h8M12 17v4', 'M8 8h8M8 12h5'],
  homework: ['M4 3h12l4 4v14H4zM15 3v5h5', 'M8 14l2 2 5-5'],
  settings: ['M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', 'M19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14 3h-4l-.5 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6A7 7 0 0 0 5 12q0 .6.1 1.2l-2 1.6 2 3.4 2.4-1q.9.8 2 1.2L10 21h4l.5-2.6q1.1-.4 2-1.2l2.4 1 2-3.4-2-1.6q.1-.6.1-1.2'],
  search: ['M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z', 'M16 16l5 5'],
  calendar: ['M4 5h16v16H4zM4 10h16M8 3v4M16 3v4', 'M8 14h3v3H8z'],
  clock: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M12 7v5l3 2'],
  cloud: ['M6 20a5 5 0 0 1-1-10 7 7 0 0 1 14-1 5.5 5.5 0 0 1-1 11z', ''],
  lock: ['M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4', 'M12 15v2'],
  signout: ['M10 4H5v16h5M14 8l4 4-4 4M18 12H9', ''],
  user: ['M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 7 0 0 1 16 0', ''],
  offline: ['M2 9q10-8 20 0M5 13q7-5 14 0M9 17q3-2 6 0', 'M3 3l18 18'],
  info: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M12 11v5M12 8h.01'],
  warning: ['M12 3l10 18H2z', 'M12 10v5M12 18h.01'],
  trash: ['M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14', 'M10 11v6M14 11v6'],
  download: ['M4 15v3q0 3 3 3h10q3 0 3-3v-3', 'M12 3v12M7 10l5 5 5-5'],
  copy: ['M8 8h12v12H8zM4 16V4h12', ''],
  palette: ['M12 21a9 9 0 1 1 9-9q0 4-4 4h-2q-2 0-2 2 0 3-1 3z', 'M7.5 11.5h.01M10 7.5h.01M15 7.5h.01'],
  home: ['M3 11l9-8 9 8M5 10v11h14V10', 'M10 21v-6h4v6'],
  maximize: ['M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7', ''],
  restore: ['M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7', ''],
  web: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3q4 4 4 9t-4 9q-4-4-4-9t4-9', ''],
  key: ['M15 3a6 6 0 1 1-4.5 10L3 20.5V22h3v-2h2v-2h2l.5-.5A6 6 0 0 1 15 3z', 'M17 7h.01'],
  shield: ['M12 2l8 3v6q0 7-8 11-8-4-8-11V5z', 'M9 12l2 2 4-4'],
  mic: ['M12 2q3 0 3 3v6q0 3-3 3t-3-3V5q0-3 3-3zM5 11a7 7 0 0 0 14 0M12 18v4', 'M9 22h6'],
  micOff: ['M15 9V5q0-3-3-3-2 0-2.7 1.5M9 9v2q0 3 3 3 1 0 1.8-.5M5 11a7 7 0 0 0 11.5 5.3M19 11q0 1-.3 2M12 18v4', 'M3 3l18 18'],
  camera: ['M4 6h10q2 0 2 2v8q0 2-2 2H4q-2 0-2-2V8q0-2 2-2zM16 10.5l6-3.5v10l-6-3.5', 'M6 10h3'],
  cameraOff: ['M9 6h5q2 0 2 2v5M16 16q0 2-2 2H4q-2 0-2-2V8q0-1.5 1.2-1.9M16 10.5l6-3.5v10l-3-1.7', 'M3 3l18 18'],
  screen: ['M3 4h18v12H3zM8 21h8M12 16v5', 'M12 13V7m-3 3l3-3 3 3'],
  record: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0'],
  pause: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM10 9v6M14 9v6', ''],
  stop: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M9 9h6v6H9z'],
  sound: ['M4 9h4l5-4v14l-5-4H4z', 'M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12'],
  link: ['M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1', ''],
  play: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M10 8.5v7l6-3.5z'],
  qr: ['M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3z', 'M14 14h3v3h-3zM18 18h3v3h-3zM14 20h1M20 14h1'],
  grid: ['M4 3h16v18H4zM4 9h16M4 15h16M10 3v18', ''],
  maths: ['M3.5 7.5h7M7 4v7M13.5 7.5h7M3.5 15h7M3.5 19h7', 'M14.5 14.5l5 5M19.5 14.5l-5 5'],
  calculator: ['M6 2h12q2 0 2 2v16q0 2-2 2H6q-2 0-2-2V4q0-2 2-2zM7.5 6h9v3.5h-9z', 'M8 13.5h.01M12 13.5h.01M16 13.5h.01M8 17.5h.01M12 17.5h.01M16 17.5h.01'],
  equation: ['M3 13l2.5-1L8 20l4-16h9', 'M13 11l6 7M19 11l-6 7'],
  graph: ['M4 3v17h17', 'M7 17q4 0 5.5-6T20 5'],
  together: ['M3 4h18v15H3zM5.5 14q2-7 4 0M14.5 14q2-7 4 0', 'M12 4v15'],
  ruler: ['M3 15L15 3l6 6L9 21z', 'M7 11l2 2M10 8l3 3M13 5l2 2'],
  protractor: ['M2 18a10 10 0 0 1 20 0zM8 18a4 4 0 0 1 8 0', 'M12 8v2.5M5.5 11.5l1.6 1.6M18.5 11.5l-1.6 1.6'],
  compass: ['M12 5.5L6 21M12 5.5L18 19M12 2v1', 'M13.5 4a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0M17 21q-5 2-10 0'],
  template: ['M3 4h18v16H3zM3 9h18M10 9v11', 'M13.5 13h4M13.5 16.5h4'],
  sticky: ['M4 4h16v10l-6 6H4z', 'M20 14h-6v6'],
  dots: ['M5 12h.01M12 12h.01M19 12h.01', ''],
  grip: ['M9 5h.01M9 12h.01M9 19h.01M15 5h.01M15 12h.01M15 19h.01', ''],
};

export const ICON_NAMES = Object.keys(I);

export function Icon({ name, size = 24, label, className = '', style }) {
  const [main, accent] = I[name] || I.dots;
  return (
    <svg
      className={'icon ' + className}
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      style={style}
      focusable="false"
    >
      <path d={main} />
      {accent ? <path d={accent} stroke="var(--accent, #c92026)" /> : null}
    </svg>
  );
}

// The original BrainADZ joined reversed-B and r vector (Assets/BR.svg), unmodified.
export const BR_PATH =
  'M16.297,10.223L9.422,10.210C7.221,10.206 6.123,9.261 6.127,7.375C6.129,6.380 6.412,5.660 6.976,5.216C7.540,4.772 8.463,4.551 9.746,4.553L16.307,4.566L16.297,10.223M16.275,21.695L9.360,21.682C8.103,21.679 7.122,21.324 6.416,20.616C5.710,19.907 5.358,19.016 5.360,17.942C5.363,16.790 5.711,15.952 6.406,15.430C7.101,14.907 8.064,14.647 9.295,14.649L16.288,14.662L16.275,21.695M26.848,6.275C26.323,6.274 25.812,6.299 25.315,6.351C24.817,6.403 24.326,6.528 23.841,6.725C23.356,6.922 22.884,7.204 22.425,7.573C22.130,7.810 21.844,8.114 21.564,8.471L21.581,0.058L8.733,0.033C6.167,0.028 4.214,0.660 2.876,1.927C1.538,3.196 0.867,4.929 0.863,7.129C0.860,8.256 1.160,9.258 1.761,10.136C2.362,11.016 3.120,11.639 4.036,12.007C3.485,12.216 2.968,12.483 2.482,12.810C1.997,13.136 1.577,13.554 1.223,14.064C0.868,14.574 0.586,15.177 0.375,15.870C0.164,16.564 0.057,17.382 0.056,18.325C0.051,20.708 0.847,22.602 2.441,24.006C4.036,25.411 6.484,26.116 9.784,26.122L16.281,26.134L21.388,26.144L21.531,26.144L21.553,14.614C22.003,12.482 23.513,11.415 26.091,11.420C26.563,11.421 27.034,11.461 27.506,11.541L27.516,6.276L26.848,6.275';

export function BRGlyph({ size = 32, color = '#223f86' }) {
  return (
    <svg viewBox="0 0 27.6 26.3" width={size} height={size * (26.3 / 27.6)} aria-hidden="true" focusable="false" shapeRendering="geometricPrecision">
      <path fill={color} fillRule="evenodd" d={BR_PATH} />
    </svg>
  );
}

// White rounded tile, soft shadow, blue glyph and the short red line (BR-reference.webp).
export function BRTile({ size = 64, className = '', style, ...rest }) {
  return (
    <span className={'br-tile ' + className} style={{ ...style, '--tile': size + 'px' }} {...rest}>
      <BRGlyph size={size * 0.5} />
    </span>
  );
}
