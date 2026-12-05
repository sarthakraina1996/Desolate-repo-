// Illustrations for the demo library, drawn as SVG and rasterised with sharp, so the demo needs
// no stock photos. Real clients upload their own photos and videos.
import sharp from 'sharp';

const wrap = (w, h, body, bg) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${bg}${body}</svg>`;

const icedLatte = () =>
  wrap(
    1600,
    1200,
    `<defs>
      <linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F6E7D3"/><stop offset="1" stop-color="#E7C9A5"/></linearGradient>
      <linearGradient id="coffee" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#C08A5B"/><stop offset="0.45" stop-color="#8A5530"/><stop offset="1" stop-color="#4A2A15"/></linearGradient>
      <linearGradient id="glass" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ffffff" stop-opacity="0.55"/><stop offset="0.2" stop-color="#ffffff" stop-opacity="0.1"/><stop offset="0.85" stop-color="#ffffff" stop-opacity="0.05"/><stop offset="1" stop-color="#ffffff" stop-opacity="0.45"/></linearGradient>
    </defs>
    <circle cx="1250" cy="230" r="260" fill="#F2B33D" opacity="0.25"/>
    <circle cx="260" cy="980" r="320" fill="#C8202A" opacity="0.08"/>
    <ellipse cx="800" cy="1080" rx="330" ry="40" fill="#5A3A20" opacity="0.18"/>
    <rect x="1010" y="160" width="26" height="470" rx="13" transform="rotate(12 1023 400)" fill="#C8202A"/>
    <path d="M520 300 L1080 300 L1010 1060 Q800 1090 590 1060 Z" fill="url(#coffee)"/>
    <path d="M520 300 L1080 300 L1066 450 Q800 500 534 450 Z" fill="#FFF7EE" opacity="0.95"/>
    <path d="M534 450 Q800 520 1066 450 L1052 600 Q800 650 548 600 Z" fill="#E3B88E" opacity="0.75"/>
    <g opacity="0.85">
      <rect x="600" y="330" width="130" height="120" rx="22" transform="rotate(-12 665 390)" fill="#ffffff" fill-opacity="0.6" stroke="#ffffff"/>
      <rect x="760" y="360" width="140" height="125" rx="22" transform="rotate(9 830 420)" fill="#ffffff" fill-opacity="0.5" stroke="#ffffff"/>
      <rect x="880" y="320" width="120" height="110" rx="20" transform="rotate(-6 940 375)" fill="#ffffff" fill-opacity="0.55" stroke="#ffffff"/>
    </g>
    <path d="M500 280 L1100 280 L1020 1070 Q800 1105 580 1070 Z" fill="url(#glass)" stroke="#ffffff" stroke-opacity="0.8" stroke-width="6"/>
    <ellipse cx="800" cy="282" rx="300" ry="34" fill="none" stroke="#ffffff" stroke-width="8" stroke-opacity="0.9"/>`,
    '<rect width="1600" height="1200" fill="url(#g)"/>',
  );

const cappuccino = () =>
  wrap(
    1600,
    1200,
    `<circle cx="800" cy="600" r="430" fill="#ffffff"/><circle cx="800" cy="600" r="430" fill="none" stroke="#E5DED5" stroke-width="16"/>
     <circle cx="800" cy="600" r="300" fill="#F4ECE2"/><circle cx="800" cy="600" r="270" fill="#A0663B"/><circle cx="800" cy="600" r="250" fill="#C68B59"/>
     <path d="M800 420 C700 470 690 560 800 600 C910 560 900 470 800 420 Z M800 600 C680 640 680 720 800 780 C920 720 920 640 800 600 Z" fill="#FBF3E8"/>
     <path d="M1100 600 q120 0 120 90 q0 90 -120 90" fill="none" stroke="#ffffff" stroke-width="60"/>`,
    '<rect width="1600" height="1200" fill="#2C4A3E"/><circle cx="200" cy="150" r="220" fill="#ffffff" opacity="0.05"/>',
  );

const croissant = () =>
  wrap(
    1600,
    1200,
    `<defs><linearGradient id="c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F3B860"/><stop offset="1" stop-color="#B8641F"/></linearGradient></defs>
     <ellipse cx="800" cy="900" rx="520" ry="60" fill="#7A4B22" opacity="0.15"/>
     <path d="M300 760 C380 420 700 300 800 300 C900 300 1220 420 1300 760 C1180 700 1080 690 1000 720 C930 600 870 560 800 560 C730 560 670 600 600 720 C520 690 420 700 300 760 Z" fill="url(#c)"/>
     <path d="M560 420 C620 520 640 620 600 720 M800 310 L800 560 M1040 420 C980 520 960 620 1000 720" stroke="#8C4A14" stroke-width="16" fill="none" stroke-linecap="round" opacity="0.6"/>`,
    '<rect width="1600" height="1200" fill="#FCEBD7"/><circle cx="1350" cy="220" r="200" fill="#D9480F" opacity="0.12"/>',
  );

const breakfast = () =>
  wrap(
    1600,
    1200,
    `<circle cx="800" cy="620" r="440" fill="#FFFFFF"/><circle cx="800" cy="620" r="440" fill="none" stroke="#E2E8F0" stroke-width="14"/>
     <ellipse cx="650" cy="560" rx="170" ry="150" fill="#FFFFFF" stroke="#F1F5F9" stroke-width="8"/><circle cx="660" cy="560" r="70" fill="#F7B500"/>
     <rect x="820" y="420" width="260" height="230" rx="40" fill="#D79A4E"/><rect x="845" y="445" width="210" height="180" rx="30" fill="#F1C886"/>
     <circle cx="760" cy="800" r="60" fill="#E03131"/><circle cx="860" cy="790" r="55" fill="#2F9E44"/><circle cx="950" cy="780" r="45" fill="#E03131"/>`,
    '<rect width="1600" height="1200" fill="#E7F0FF"/>',
  );

const lunch = () =>
  wrap(
    1600,
    1200,
    `<ellipse cx="800" cy="700" rx="460" ry="300" fill="#ffffff"/><path d="M340 640 Q800 1180 1260 640 Z" fill="#F8FAFC" stroke="#E2E8F0" stroke-width="10"/>
     <ellipse cx="800" cy="640" rx="440" ry="120" fill="#F59F00"/><circle cx="640" cy="610" r="60" fill="#2F9E44"/><circle cx="780" cy="590" r="55" fill="#E8590C"/><circle cx="930" cy="615" r="62" fill="#2F9E44"/>
     <circle cx="700" cy="660" r="40" fill="#FFF3BF"/><circle cx="880" cy="665" r="45" fill="#FFF3BF"/>`,
    '<rect width="1600" height="1200" fill="#FFF4E6"/>',
  );

const evergreen = (name) =>
  wrap(
    1920,
    1080,
    `<circle cx="1650" cy="160" r="300" fill="#C8202A" opacity="0.10"/><circle cx="220" cy="940" r="360" fill="#233E85" opacity="0.08"/>
     <text x="960" y="500" font-family="Inter" font-size="120" font-weight="800" fill="#14214D" text-anchor="middle">${name}</text>
     <text x="960" y="600" font-family="Inter" font-size="46" fill="#5B6785" text-anchor="middle">Fresh coffee, baked every morning</text>
     <rect x="900" y="650" width="120" height="8" rx="4" fill="#C8202A"/>`,
    '<rect width="1920" height="1080" fill="#FFFFFF"/>',
  );

const logo = (name, color = '#B5462A') =>
  wrap(
    960,
    300,
    `<circle cx="150" cy="150" r="110" fill="${color}"/><path d="M110 120 h80 v60 a40 40 0 0 1 -80 0 Z" fill="#fff"/><path d="M190 135 q30 0 30 25 q0 25 -30 25" stroke="#fff" stroke-width="12" fill="none"/>
     <text x="290" y="180" font-family="Inter" font-size="88" font-weight="800" fill="#2B1B12">${name}</text>`,
    '',
  );

const school = () =>
  wrap(
    1600,
    1200,
    `<rect x="400" y="420" width="800" height="520" fill="#FFFFFF" stroke="#1F7A4D" stroke-width="14"/><path d="M360 440 L800 180 L1240 440 Z" fill="#1F7A4D"/>
     <rect x="740" y="700" width="120" height="240" fill="#1F7A4D"/><rect x="490" y="520" width="140" height="120" fill="#BFE3CF"/><rect x="970" y="520" width="140" height="120" fill="#BFE3CF"/>`,
    '<rect width="1600" height="1200" fill="#EAF6EF"/>',
  );

export const ART = {
  icedLatte,
  cappuccino,
  croissant,
  breakfast,
  lunch,
  school,
  evergreen,
  logo,
};

export async function drawArt(svg, file, { png = false } = {}) {
  const img = sharp(Buffer.from(svg));
  if (png) await img.png().toFile(file);
  else await img.jpeg({ quality: 88 }).toFile(file);
}
