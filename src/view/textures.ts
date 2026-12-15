// Textures drawn on a canvas at start-up: no image files to download for the ground, sky, glow and icons.
import * as THREE from 'three';

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return { c, g: c.getContext('2d') as CanvasRenderingContext2D };
}
function tex(c: HTMLCanvasElement, repeat = true) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
// deterministic noise so every load looks the same
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

/** Pebbled ballast tile. Rails and sleepers are modeled as lit 3D geometry in World. */
export function trackTexture() {
  const S = 512;
  const { c, g } = canvas(S, S);
  g.fillStyle = '#81796f';
  g.fillRect(0, 0, S, S);
  // Layer several sizes of angular stones so the ballast has depth at game distance.
  for (let i = 0; i < 7400; i++) {
    const v = 78 + rnd() * 92;
    const x = rnd() * S, y = rnd() * S;
    const rx = 1 + rnd() * 3.8, ry = 0.8 + rnd() * 2.8;
    g.fillStyle = `rgba(${v + 10},${v + 5},${v - 3},${0.35 + rnd() * 0.55})`;
    g.beginPath();
    g.ellipse(x, y, rx, ry, rnd() * Math.PI, 0, Math.PI * 2);
    g.fill();
  }
  // A faint compacted-stone bed beneath the future rail lines.
  for (const x of [0.24, 0.76]) {
    const bed = g.createLinearGradient(x * S - 24, 0, x * S + 24, 0);
    bed.addColorStop(0, 'rgba(45,42,39,0)');
    bed.addColorStop(0.5, 'rgba(45,42,39,0.22)');
    bed.addColorStop(1, 'rgba(45,42,39,0)');
    g.fillStyle = bed;
    g.fillRect(x * S - 24, 0, 48, S);
  }
  return tex(c);
}

/** Worn timber grain for raised sleeper meshes. */
export function sleeperTexture() {
  const { c, g } = canvas(256, 64);
  const wood = g.createLinearGradient(0, 0, 0, 64);
  wood.addColorStop(0, '#4e382a');
  wood.addColorStop(0.18, '#75533b');
  wood.addColorStop(0.5, '#684a35');
  wood.addColorStop(0.82, '#75533b');
  wood.addColorStop(1, '#493326');
  g.fillStyle = wood;
  g.fillRect(0, 0, 256, 64);
  for (let i = 0; i < 58; i++) {
    const y = rnd() * 64;
    g.strokeStyle = i % 4 === 0 ? 'rgba(38,27,20,0.32)' : 'rgba(205,157,104,0.12)';
    g.lineWidth = 0.5 + rnd() * 1.2;
    g.beginPath();
    g.moveTo(0, y);
    g.bezierCurveTo(64, y + rnd() * 5 - 2.5, 192, y + rnd() * 5 - 2.5, 256, y + rnd() * 5 - 2.5);
    g.stroke();
  }
  for (let i = 0; i < 900; i++) {
    const v = 55 + rnd() * 115;
    g.fillStyle = `rgba(${v},${v * 0.72},${v * 0.5},${0.08 + rnd() * 0.2})`;
    g.fillRect(rnd() * 256, rnd() * 64, 1 + rnd() * 2, 1);
  }
  return tex(c, false);
}

/** Paving slabs for the sidewalks. */
export function pavingTexture() {
  const S = 256;
  const { c, g } = canvas(S, S);
  g.fillStyle = '#c7bfb1';
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 900; i++) {
    const v = 175 + rnd() * 40;
    g.fillStyle = `rgba(${v},${v - 6},${v - 16},0.5)`;
    g.fillRect(rnd() * S, rnd() * S, 2, 2);
  }
  g.strokeStyle = '#9d9587';
  g.lineWidth = 4;
  for (let k = 0; k <= 2; k++) {
    g.beginPath(); g.moveTo(0, k * 128); g.lineTo(S, k * 128); g.stroke();
    g.beginPath(); g.moveTo(k * 128, 0); g.lineTo(k * 128, S); g.stroke();
  }
  return tex(c);
}

export function groundTexture() {
  const S = 128;
  const { c, g } = canvas(S, S);
  g.fillStyle = '#7d9a5c';
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 500; i++) {
    const v = rnd();
    g.fillStyle = v > 0.5 ? 'rgba(95,125,70,0.6)' : 'rgba(140,165,95,0.5)';
    g.fillRect(rnd() * S, rnd() * S, 3, 3);
  }
  return tex(c);
}

export function skyTexture(top = '#3f8fe0', middle = '#8cc4f0', horizon = '#ffd9b0') {
  const { c, g } = canvas(4, 256);
  paintSky(g, top, middle, horizon);
  const t = tex(c, false);
  return t;
}
export function updateSkyTexture(texture: THREE.Texture, top: string, middle: string, horizon: string) {
  const image = texture.image as HTMLCanvasElement;
  const g = image.getContext('2d');
  if (!g) return;
  paintSky(g, top, middle, horizon);
  texture.needsUpdate = true;
}
function paintSky(g: CanvasRenderingContext2D, top: string, middle: string, horizon: string) {
  const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, top);
  gr.addColorStop(0.45, middle);
  gr.addColorStop(0.7, horizon);
  gr.addColorStop(1, horizon);
  g.fillStyle = gr;
  g.fillRect(0, 0, 4, 256);
}
export const HORIZON = new THREE.Color('#f6dcc0');

/** Soft round dot for glows and sparks. */
export function glowTexture() {
  const S = 64;
  const { c, g } = canvas(S, S);
  const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.25, 'rgba(255,255,255,0.65)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, S, S);
  return tex(c, false);
}

/** Power-up cards: a rounded tile with a simple drawn icon. */
export function powerTexture(kind: 'magnet' | 'shoes' | 'double') {
  const S = 128;
  const { c, g } = canvas(S, S);
  const bg = { magnet: '#e8414b', shoes: '#2fb36b', double: '#f2a516' }[kind];
  g.fillStyle = 'rgba(255,255,255,0.95)';
  round(g, 4, 4, S - 8, S - 8, 26);
  g.fill();
  g.fillStyle = bg;
  round(g, 12, 12, S - 24, S - 24, 20);
  g.fill();
  g.lineCap = 'round';
  g.strokeStyle = '#fff';
  g.fillStyle = '#fff';
  if (kind === 'magnet') {
    g.lineWidth = 18;
    g.beginPath();
    g.arc(64, 60, 26, Math.PI, 0, true);
    g.stroke();
    g.beginPath(); g.moveTo(38, 60); g.lineTo(38, 88); g.moveTo(90, 60); g.lineTo(90, 88); g.stroke();
    g.strokeStyle = '#2a2a2a';
    g.lineWidth = 18;
    g.lineCap = 'butt';
    g.beginPath(); g.moveTo(38, 84); g.lineTo(38, 98); g.moveTo(90, 84); g.lineTo(90, 98); g.stroke();
  } else if (kind === 'shoes') {
    // a sneaker on a spring
    g.beginPath();
    g.moveTo(30, 70); g.lineTo(30, 40); g.lineTo(52, 40); g.quadraticCurveTo(60, 58, 96, 62);
    g.quadraticCurveTo(104, 64, 102, 74); g.lineTo(30, 74); g.closePath();
    g.fill();
    g.strokeStyle = '#fff';
    g.lineWidth = 6;
    g.beginPath();
    for (let i = 0; i < 4; i++) { g.moveTo(44, 82 + i * 6); g.lineTo(84, 85 + i * 6); }
    g.stroke();
  } else {
    g.font = 'bold 64px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('×2', 64, 68);
  }
  return tex(c, false);
}

function round(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/** Steel grip plate with warning marks kept to the ramp edges. */
export function rampTexture() {
  const S = 256;
  const { c, g } = canvas(S, S);
  g.fillStyle = '#727c80';
  g.fillRect(0, 0, S, S);
  // Fine crosswise seams break up the broad metal surface without reading as stripes.
  for (let y = 0; y < S; y += 22) {
    g.fillStyle = '#5f696d';
    g.fillRect(15, y, S - 30, 2);
    g.fillStyle = 'rgba(220,230,232,0.16)';
    g.fillRect(15, y + 2, S - 30, 1);
  }

  const edge = 15;
  for (const x of [0, S - edge]) {
    g.fillStyle = '#c69b32';
    g.fillRect(x, 0, edge, S);
    g.save();
    g.beginPath();
    g.rect(x, 0, edge, S);
    g.clip();
    g.fillStyle = '#293237';
    for (let y = -18; y < S + 24; y += 28) {
      g.beginPath();
      g.moveTo(x - 6, y + 12);
      g.lineTo(x + edge + 6, y - 1);
      g.lineTo(x + edge + 6, y + 9);
      g.lineTo(x - 6, y + 22);
      g.closePath();
      g.fill();
    }
    g.restore();
  }
  return tex(c);
}
