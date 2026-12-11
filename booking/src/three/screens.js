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
    this.main = canvas(1024, 410);
    this.side = canvas(420, 504);
    this.band = canvas(2048, 64);
    this.mainTex = texture(this.main, false, true);
    this.sideTex = texture(this.side, false, true);
    this.bandTex = texture(this.band, true, true);
    this.lastDraw = 0;
    this.setEvent(event);
  }

  setEvent(event) {
    this.event = event;
    this.drawBand();
    this.draw(0);
  }

  // Called every frame; redraws the animated screens about 15 times a second.
  update(time, dt) {
    this.bandTex.offset.x -= dt * 0.03;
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
    ctx.arc(c.width / 2 + sway, c.height * 0.4, 62, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(c.width / 2 + sway * 0.5, c.height * 0.95, 160, 190, 0, Math.PI, 0);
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
    ctx.font = '800 38px "Inter", system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    const text = `${artist.toUpperCase()}  ·  ${title.toUpperCase()}  ·  JLN STADIUM  ·  ${formatDate(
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

  dispose() {
    this.mainTex.dispose();
    this.sideTex.dispose();
    this.bandTex.dispose();
  }
}

// Section number tags floating over the stands in the overview.
export function sectionTag(text, color) {
  const c = canvas(256, 96);
  const ctx = c.getContext('2d');
  ctx.fillStyle = 'rgba(8,6,14,0.82)';
  ctx.strokeStyle = color;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.roundRect(6, 6, 244, 84, 42);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.font = '800 48px "Inter", system-ui, sans-serif';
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
  g.addColorStop(0, 'rgba(46,242,160,0.9)');
  g.addColorStop(1, 'rgba(46,242,160,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#2ef2a0';
  ctx.beginPath();
  ctx.arc(64, 56, 30, Math.PI, 0);
  ctx.lineTo(64, 150);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#06140e';
  ctx.beginPath();
  ctx.arc(64, 56, 12, 0, Math.PI * 2);
  ctx.fill();
  return texture(c);
}
