// Live textures for the stage screens and the LED bands round the stands.
// They show the chosen event, like the screens at a real show.

import * as THREE from 'three';
import { formatDate } from '../data/events.js';

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

// gltf: textures for the Blender model's screens, whose UVs are flipped vertically.
function texture(c, repeat = false, gltf = false) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (gltf) t.flipY = false;
  t.anisotropy = 4;
  if (repeat) t.wrapS = THREE.RepeatWrapping;
  return t;
}

function fitText(ctx, text, maxWidth, size, weight = 800) {
  let s = size;
  do {
    ctx.font = `${weight} ${s}px "Inter", system-ui, sans-serif`;
    s -= 4;
  } while (ctx.measureText(text).width > maxWidth && s > 12);
}

export class EventScreens {
  constructor(event) {
    this.main = canvas(1024, 512);
    this.arena = canvas(1024, 410);
    this.side = canvas(512, 284);
    this.band = canvas(2048, 84);
    this.board = canvas(2048, 42);
    this.mainTex = texture(this.main, false, true);
    this.arenaTex = texture(this.arena, false, true);
    this.sideTex = texture(this.side, false, true);
    // The ribbons are seen from inside the ring, so their text runs the other way.
    this.bandTex = texture(this.band, true, true);
    this.bandTex.repeat.x = -1;
    this.boardTex = texture(this.board, true, true);
    this.lastDraw = 0;
    this.setEvent(event);
  }

  setEvent(event) {
    this.event = event;
    this.drawBand();
    this.drawBoard();
    this.draw(0);
  }

  // Called every frame; redraws the animated screens about 15 times a second.
  update(time, dt) {
    this.bandTex.offset.x += dt * 0.03;
    this.boardTex.offset.x -= dt * 0.02;
    if (time - this.lastDraw > 66) {
      this.lastDraw = time;
      this.draw(time / 1000);
    }
  }

  draw(t) {
    const { colors, artist, title } = this.event;
    // Main screen.
    let c = this.main;
    let ctx = c.getContext('2d');
    let g = ctx.createLinearGradient(0, 0, c.width, c.height);
    g.addColorStop(0, colors[1]);
    g.addColorStop(0.5 + 0.25 * Math.sin(t * 0.6), colors[0]);
    g.addColorStop(1, colors[1]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i++) {
      const x = c.width * (0.5 + 0.4 * Math.sin(t * (0.4 + i * 0.17) + i * 2));
      const y = c.height * (0.5 + 0.35 * Math.cos(t * (0.3 + i * 0.11) + i));
      const rg = ctx.createRadialGradient(x, y, 0, x, y, 260);
      rg.addColorStop(0, 'rgba(255,255,255,0.35)');
      rg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, c.width, c.height);
    }
    for (let i = 0; i < 6; i++) {
      const x = ((t * 120 + i * 190) % (c.width + 200)) - 100;
      ctx.fillStyle = 'rgba(255,255,255,0.07)';
      ctx.fillRect(x, 0, 28, c.height);
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = 18;
    fitText(ctx, artist.toUpperCase(), c.width - 120, 120, 900);
    ctx.fillText(artist.toUpperCase(), c.width / 2, c.height * 0.44);
    fitText(ctx, title.toUpperCase(), c.width - 200, 40, 700);
    ctx.fillText(title.toUpperCase(), c.width / 2, c.height * 0.72);
    ctx.shadowBlur = 0;
    this.mainTex.needsUpdate = true;
    this.drawArena(t);

    // Side screens: a close-up "camera feed" look.
    c = this.side;
    ctx = c.getContext('2d');
    g = ctx.createRadialGradient(
      c.width / 2,
      c.height * 0.45,
      20,
      c.width / 2,
      c.height / 2,
      c.height * 0.7,
    );
    g.addColorStop(0, colors[0]);
    g.addColorStop(1, '#05030a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, c.width, c.height);
    // A simple silhouette of a singer at the mic.
    ctx.fillStyle = 'rgba(5,3,10,0.85)';
    const sway = Math.sin(t * 1.3) * 10;
    ctx.beginPath();
    ctx.arc(c.width / 2 + sway, c.height * 0.42, 48, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(c.width / 2 + sway * 0.5, c.height * 1.05, 130, 140, 0, Math.PI, 0);
    ctx.fill();
    ctx.fillRect(c.width / 2 + 40 + sway, c.height * 0.48, 8, 160);
    ctx.fillStyle = '#fff';
    ctx.font = '800 30px "Inter", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = Math.sin(t * 4) > 0 ? '#ff3355' : '#7a1020';
    ctx.beginPath();
    ctx.arc(34, 38, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillText('LIVE', 54, 40);
    this.sideTex.needsUpdate = true;
  }

  drawBand() {
    const c = this.band;
    const ctx = c.getContext('2d');
    const { colors, artist, title, date } = this.event;
    ctx.fillStyle = '#0a0612';
    ctx.fillRect(0, 0, c.width, c.height);
    const g = ctx.createLinearGradient(0, 0, c.width, 0);
    g.addColorStop(0, colors[0]);
    g.addColorStop(0.5, '#ffffff');
    g.addColorStop(1, colors[0]);
    ctx.fillStyle = g;
    ctx.font = '800 50px "Inter", system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    const text = `${artist.toUpperCase()}  ·  ${title.toUpperCase()}  ·  BrainADZ ARENA  ·  ${formatDate(
      date,
      {
        weekday: undefined,
        year: undefined,
      },
    ).toUpperCase()}  ✦  `;
    const w = ctx.measureText(text).width;
    for (let x = 0; x < c.width; x += w) ctx.fillText(text, x + 10, c.height / 2 + 2);
    this.bandTex.needsUpdate = true;
  }

  // The big hanging screens: the arena's name, then the event, in turn.
  drawArena(t) {
    const c = this.arena;
    const ctx = c.getContext('2d');
    const { colors, artist } = this.event;
    const g = ctx.createLinearGradient(0, 0, c.width, c.height);
    g.addColorStop(0, '#120a3a');
    g.addColorStop(0.5 + 0.3 * Math.sin(t * 0.4), '#3b1d8f');
    g.addColorStop(1, '#0a1a4a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 5; i++) {
      const y = c.height * (0.15 + i * 0.18) + Math.sin(t + i) * 12;
      const lg = ctx.createLinearGradient(0, y - 30, 0, y + 30);
      lg.addColorStop(0, 'rgba(120,90,255,0)');
      lg.addColorStop(0.5, 'rgba(120,90,255,0.16)');
      lg.addColorStop(1, 'rgba(120,90,255,0)');
      ctx.fillStyle = lg;
      ctx.fillRect(0, y - 30, c.width, 60);
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const phase = Math.floor(t / 6) % 2;
    if (phase === 0) {
      ctx.fillStyle = '#ffffff';
      fitText(ctx, 'BrainADZ', c.width - 160, 150, 900);
      ctx.fillText('BrainADZ', c.width / 2, c.height * 0.42);
      ctx.fillStyle = '#8fb4ff';
      ctx.font = '700 64px "Inter", system-ui, sans-serif';
      ctx.fillText('A R E N A', c.width / 2, c.height * 0.74);
    } else {
      ctx.fillStyle = colors[0];
      ctx.fillRect(0, c.height - 18, c.width, 18);
      ctx.fillStyle = '#ffffff';
      fitText(ctx, artist.toUpperCase(), c.width - 140, 110, 900);
      ctx.fillText(artist.toUpperCase(), c.width / 2, c.height * 0.45);
      ctx.font = '700 40px "Inter", system-ui, sans-serif';
      ctx.fillStyle = '#d9ccff';
      ctx.fillText('LIVE TONIGHT AT BrainADZ ARENA', c.width / 2, c.height * 0.72);
    }
    this.arenaTex.needsUpdate = true;
  }

  // The LED advertising boards round the field.
  drawBoard() {
    const c = this.board;
    const ctx = c.getContext('2d');
    const { colors } = this.event;
    const items = ['BrainADZ ARENA', 'EVENTBOOK', 'BOOK IN 3D', 'BrainADZ', 'FAN ZONE · GATE 3'];
    const w = c.width / items.length;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 28px "Inter", system-ui, sans-serif';
    items.forEach((text, i) => {
      ctx.fillStyle = i % 2 ? colors[0] : '#1b1464';
      ctx.fillRect(i * w, 0, w, c.height);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(text, i * w + w / 2, c.height / 2 + 1);
    });
    this.boardTex.needsUpdate = true;
  }

  dispose() {
    this.arenaTex.dispose();
    this.boardTex.dispose();
    this.mainTex.dispose();
    this.sideTex.dispose();
    this.bandTex.dispose();
  }
}

// Section number tags floating over the stands in the overview.
export function sectionTag(text, color) {
  const c = canvas(256, 96);
  const ctx = c.getContext('2d');
  ctx.fillStyle = 'rgba(255,255,255,0.94)';
  ctx.strokeStyle = color;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.roundRect(6, 6, 244, 84, 42);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#1e1740';
  fitText(ctx, text, 210, 48, 800);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 50);
  return texture(c);
}

// The glowing pin over each chosen seat.
export function pinTexture() {
  const c = canvas(128, 160);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 56, 4, 64, 56, 60);
  g.addColorStop(0, 'rgba(124,58,237,0.9)');
  g.addColorStop(1, 'rgba(124,58,237,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#8b5cf6';
  ctx.beginPath();
  ctx.arc(64, 56, 30, Math.PI, 0);
  ctx.lineTo(64, 150);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(64, 56, 12, 0, Math.PI * 2);
  ctx.fill();
  return texture(c);
}

// Mowing stripes for the field (the field's UVs span 160 m).
export function grassTexture() {
  const c = canvas(1024, 1024);
  const ctx = c.getContext('2d');
  const n = 20;
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = i % 2 ? '#2f7a2c' : '#3b8f35';
    ctx.fillRect((i * c.width) / n, 0, c.width / n + 1, c.height);
  }
  // A little noise so it reads as grass, not paint.
  const img = ctx.getImageData(0, 0, c.width, c.height);
  let seed = 7;
  for (let i = 0; i < img.data.length; i += 4) {
    seed = (seed * 16807) % 2147483647;
    const k = 0.92 + (seed / 2147483647) * 0.16;
    img.data[i] *= k;
    img.data[i + 1] *= k;
    img.data[i + 2] *= k;
  }
  ctx.putImageData(img, 0, 0);
  const t = texture(c, false, true);
  t.anisotropy = 8;
  return t;
}

// Gate signs and block signs (from venue.json).
export function signTexture(sign) {
  const w = 512;
  const h = Math.round((w * sign.h) / sign.w);
  const c = canvas(w, h);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0c1330';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#3d7bff';
  ctx.textBaseline = 'middle';
  if (sign.kind === 'gate') {
    ctx.fillRect(0, 0, 14, h);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    fitText(ctx, sign.text, w - 60, h * 0.7, 800);
    ctx.fillText(sign.text, w / 2 + 6, h / 2 + 2);
  } else {
    ctx.fillRect(0, 0, w, 16);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.font = `900 ${Math.round(h * 0.38)}px "Inter", system-ui, sans-serif`;
    ctx.fillText(sign.text, 36, h * 0.38);
    ctx.font = `600 ${Math.round(h * 0.11)}px "Inter", system-ui, sans-serif`;
    ctx.fillStyle = '#b9c8ff';
    ctx.fillText(sign.sub || '', 36, h * 0.74);
    ctx.font = `900 ${Math.round(h * 0.3)}px "Inter", system-ui, sans-serif`;
    ctx.textAlign = 'right';
    ctx.fillStyle = '#3d7bff';
    ctx.fillText('→', w - 30, h * 0.38);
  }
  return texture(c);
}
