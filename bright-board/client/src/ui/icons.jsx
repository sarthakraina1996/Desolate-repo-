import I from './icon-paths.js';

// Outlined icons on a 24-unit grid with a 1.75 line and round ends. In a button each has a small movement of
// its own, set off the way the picture icons are (styles/pics.css).
const HOW = {
  back: 'back prev undo', forth: 'next forward redo play external send signout share-out', turn: 'plus close', unwind: 'refresh history', shake: 'trash warning bell', pop: 'check cloudCheck verified',
  hop: 'share upload up home lock', dip: 'download down', 'grow-all': 'maximize expand focus', write: 'pen pencil highlight homework', sway: 'hand leaf flag', look: 'search', blink: 'eye eyeOff live mic record astra captions',
};
const MOVE = Object.fromEntries(Object.entries(HOW).flatMap(([how, names]) => names.split(' ').map((n) => [n, how])));
export const ICON_NAMES = Object.keys(I);

export function Icon({ name, size = 24, label, className = '', style }) {
  const [main, accent] = I[name] || I.dots;
  return (
    <svg
      className={`icon mv mv-${MOVE[name] || 'tap'} ${className}`}
      data-icon={name}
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
      {accent ? <path d={accent} /> : null}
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
