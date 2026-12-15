// Create small, game-ready neighbourhood GLBs and append them to scenery.glb.
// The source GLBs are also kept in art/source-glb and imported by build_assets.py.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const SOURCE_DIR = 'art/source-glb';
const SCENERY = 'public/assets/scenery.glb';
const align4 = (n) => (n + 3) & ~3;

const materials = [
  ['warm plaster', [0.83, 0.72, 0.54, 1]],
  ['cream trim', [0.96, 0.88, 0.69, 1]],
  ['dark timber', [0.23, 0.12, 0.075, 1]],
  ['terracotta roof', [0.63, 0.12, 0.075, 1]],
  ['roof shadow', [0.28, 0.34, 0.35, 1]],
  ['blue glass', [0.08, 0.31, 0.43, 1]],
  ['deep glass', [0.025, 0.085, 0.12, 1]],
  ['brick', [0.55, 0.22, 0.13, 1]],
  ['sage paint', [0.27, 0.43, 0.31, 1]],
  ['teal paint', [0.04, 0.31, 0.33, 1]],
  ['awning gold', [0.96, 0.57, 0.14, 1]],
  ['awning cream', [0.99, 0.9, 0.66, 1]],
  ['stone', [0.43, 0.43, 0.4, 1]],
  ['paving', [0.61, 0.56, 0.46, 1]],
  ['grass', [0.25, 0.43, 0.22, 1]],
  ['grass light', [0.38, 0.54, 0.26, 1]],
  ['soil', [0.29, 0.18, 0.1, 1]],
  ['wood fence', [0.38, 0.23, 0.12, 1]],
  ['leaf', [0.17, 0.38, 0.14, 1]],
  ['leaf light', [0.36, 0.51, 0.18, 1]],
  ['metal', [0.22, 0.28, 0.3, 1]],
  ['rust', [0.54, 0.25, 0.12, 1]],
];

function asset(name) {
  const buckets = materials.map(() => ({ p: [], n: [], i: [] }));
  function tri(mat, points, normal) {
    const b = buckets[mat];
    const base = b.p.length / 3;
    for (const point of points) {
      b.p.push(...point);
      b.n.push(...normal);
      b.i.push(b.i.length);
    }
  }
  function box(mat, center, size, rotation = [0, 0, 0]) {
    const [cx, cy, cz] = center, [sx, sy, sz] = size;
    const [rx, ry, rz] = rotation;
    const rotateVec = (p) => {
      let [x, y, z] = p;
      let c = Math.cos(rx), s = Math.sin(rx); [y, z] = [y * c - z * s, y * s + z * c];
      c = Math.cos(ry); s = Math.sin(ry); [x, z] = [x * c + z * s, -x * s + z * c];
      c = Math.cos(rz); s = Math.sin(rz); [x, y] = [x * c - y * s, x * s + y * c];
      return [x, y, z];
    };
    const transform = (p) => rotateVec(p).map((v, i) => v + [cx, cy, cz][i]);
    const x0 = -sx / 2, x1 = sx / 2, y0 = -sy / 2, y1 = sy / 2, z0 = -sz / 2, z1 = sz / 2;
    const faces = [
      [[x1,y0,z0],[x1,y1,z0],[x1,y1,z1],[x1,y0,z1],[1,0,0]],
      [[x0,y0,z1],[x0,y1,z1],[x0,y1,z0],[x0,y0,z0],[-1,0,0]],
      [[x0,y1,z0],[x0,y1,z1],[x1,y1,z1],[x1,y1,z0],[0,1,0]],
      [[x0,y0,z1],[x0,y0,z0],[x1,y0,z0],[x1,y0,z1],[0,-1,0]],
      [[x1,y0,z1],[x1,y1,z1],[x0,y1,z1],[x0,y0,z1],[0,0,1]],
      [[x0,y0,z0],[x0,y1,z0],[x1,y1,z0],[x1,y0,z0],[0,0,-1]],
    ];
    for (const [a,b,c,d,n] of faces) {
      const nn = rotateVec(n);
      tri(mat, [transform(a), transform(b), transform(c)], nn);
      tri(mat, [transform(a), transform(c), transform(d)], nn);
    }
  }
  function windowFront(x, y, z, w = 1.25, h = 1.55, frame = 1) {
    box(2, [x, y, z], [w + 0.2, h + 0.2, 0.13]);
    box(5, [x, y, z - 0.085], [w, h, 0.05]);
    box(frame, [x, y, z - 0.12], [0.09, h + 0.12, 0.08]);
    box(frame, [x, y, z - 0.12], [w + 0.12, 0.09, 0.08]);
    box(frame, [x, y, z - 0.12], [0.07, h, 0.08]);
    box(frame, [x, y, z - 0.12], [w, 0.07, 0.08]);
  }
  function roof(length, depth, eaveY, ridgeY, eaveZ, material) {
    const run = depth / 2 + 0.35, rise = ridgeY - eaveY;
    const angle = Math.atan2(rise, run), slope = Math.hypot(run, rise);
    box(material, [0, (ridgeY + eaveY) / 2, eaveZ / 2], [length + 0.8, 0.28, slope], [angle, 0, 0]);
    box(material, [0, (ridgeY + eaveY) / 2, -eaveZ / 2], [length + 0.8, 0.28, slope], [-angle, 0, 0]);
    box(2, [0, ridgeY - 0.16, 0], [length + 0.45, 0.22, 0.32]);
  }
  function gableFaces(mat, halfWidth, z, eaveY, ridgeY) {
    const left = [-halfWidth, eaveY, z], right = [halfWidth, eaveY, z], peak = [0, ridgeY, z];
    if (z < 0) tri(mat, [left, peak, right], [0, 0, -1]);
    else tri(mat, [left, right, peak], [0, 0, 1]);
  }
  function shrub(x, z, s = 1, mat = 18) {
    box(2, [x, 0.32 * s, z], [0.22 * s, 0.64 * s, 0.22 * s]);
    box(mat, [x, 0.82 * s, z], [0.9 * s, 0.82 * s, 0.85 * s], [0, 0.2, 0.08]);
    box(19, [x + 0.22 * s, 0.96 * s, z - 0.08 * s], [0.48 * s, 0.5 * s, 0.52 * s], [0.12, 0.1, 0]);
  }
  function fenceLine(axis, fixed, start, end, height = 1.2) {
    const count = Math.floor((end - start) / 1.35);
    for (let i = 0; i <= count; i++) {
      const t = start + (end - start) * i / count;
      const p = axis === 'x' ? [t, height / 2, fixed] : [fixed, height / 2, t];
      box(17, p, axis === 'x' ? [0.15, height, 0.15] : [0.15, height, 0.15]);
    }
    for (const y of [height * 0.34, height * 0.78]) {
      box(17, axis === 'x' ? [(start + end) / 2, y, fixed] : [fixed, y, (start + end) / 2],
        axis === 'x' ? [end - start, 0.12, 0.14] : [0.14, 0.12, end - start]);
    }
  }
  function tree(x, z, scale = 1) {
    box(2, [x, 1.25 * scale, z], [0.42 * scale, 2.5 * scale, 0.42 * scale]);
    box(18, [x, 3.15 * scale, z], [1.9 * scale, 2.15 * scale, 1.8 * scale]);
    box(19, [x - 0.42 * scale, 3.65 * scale, z + 0.2 * scale], [1.25 * scale, 1.3 * scale, 1.2 * scale], [0.1, 0.3, 0.08]);
  }

  if (name === 'house6') {
    // A cheerful corner grocer with a red pitched roof and striped shop canopy.
    box(0, [0, 3.15, 0], [10.8, 6.3, 6.8]);
    box(7, [0, 0.52, -3.45], [10.9, 1.04, 0.2]);
    gableFaces(0, 5.4, -3.4, 6.2, 8.65);
    gableFaces(0, 5.4, 3.4, 6.2, 8.65);
    roof(10.8, 7.4, 6.2, 8.65, 3.4, 3);
    box(1, [-3.1, 1.45, -3.48], [1.35, 2.9, 0.15]);
    box(2, [-3.1, 1.45, -3.59], [0.15, 2.9, 0.09]);
    box(11, [-3.1, 2.45, -3.66], [1.1, 0.13, 0.05]);
    windowFront(0.05, 3.75, -3.47, 2.0, 1.85, 1);
    windowFront(3.0, 3.75, -3.47, 1.4, 1.85, 1);
    box(10, [0.05, 5.05, -3.82], [2.35, 0.34, 0.85]);
    box(11, [0.05, 5.27, -3.82], [2.35, 0.1, 0.85]);
    for (let i = 0; i < 8; i++) box(i % 2 ? 9 : 10, [-3.6 + i * 1.0, 5.02, -3.79], [0.49, 0.55, 0.68]);
    box(2, [0, 6.13, -3.53], [4.7, 0.7, 0.2]);
    box(11, [0, 6.13, -3.66], [4.35, 0.43, 0.08]);
    for (const x of [-4.9, 4.9]) box(2, [x, 3.15, -3.54], [0.24, 6.25, 0.28]);
  } else if (name === 'house7') {
    // A rail-side workshop with broad roller doors and a slate roof.
    box(8, [0, 2.95, 0], [12.7, 5.9, 7.6]);
    box(12, [0, 0.38, -3.84], [12.8, 0.76, 0.22]);
    gableFaces(8, 6.35, -3.8, 5.7, 7.95);
    gableFaces(8, 6.35, 3.8, 5.7, 7.95);
    roof(12.7, 8.15, 5.7, 7.95, 3.8, 4);
    for (const x of [-3.25, 2.65]) {
      box(20, [x, 2.05, -3.92], [3.55, 3.85, 0.2]);
      box(6, [x, 2.05, -4.045], [3.3, 3.6, 0.07]);
      for (let y = 0.55; y < 3.8; y += 0.46) box(12, [x, y, -4.1], [3.22, 0.075, 0.08]);
      box(2, [x - 1.82, 2.0, -4.02], [0.17, 4, 0.22]);
      box(2, [x + 1.82, 2.0, -4.02], [0.17, 4, 0.22]);
    }
    windowFront(5.0, 4.1, -3.84, 1.2, 1.05, 12);
    box(2, [0, 5.4, -3.9], [3.5, 0.55, 0.25]);
    box(11, [0, 5.4, -4.05], [3.15, 0.28, 0.06]);
    for (const x of [-5.9, 5.9]) box(2, [x, 2.95, -3.86], [0.24, 5.85, 0.3]);
  } else if (name === 'house8') {
    // A compact two-storey railway neighbourhood apartment with balconies.
    box(7, [0, 4.25, 0], [10.4, 8.5, 7.2]);
    box(2, [0, 8.55, 0], [10.8, 0.24, 7.65]);
    box(3, [0, 8.92, 0], [10.35, 0.55, 7.2]);
    box(11, [0, 8.94, -3.72], [4.7, 0.42, 0.13]);
    for (const y of [3.25, 6.55]) for (const x of [-3.35, 0, 3.35]) {
      windowFront(x, y, -3.63, 1.45, 1.6, 1);
      box(2, [x, y - 0.95, -3.92], [1.95, 0.12, 0.62]);
      box(20, [x, y - 0.58, -4.11], [1.95, 0.1, 0.1]);
      for (const dx of [-0.8, 0, 0.8]) box(20, [x + dx, y - 0.76, -4.11], [0.08, 0.43, 0.08]);
    }
    box(11, [-4.05, 1.35, -3.75], [1.35, 2.7, 0.15]);
    box(2, [-4.05, 1.35, -3.86], [0.13, 2.7, 0.08]);
    for (const x of [-4.8, 4.8]) box(2, [x, 4.25, -3.68], [0.22, 8.45, 0.24]);
  } else if (name === 'vacant_lot') {
    // Open-front fenced lot, with earth, patchy grass, a gate and a couple of weeds.
    box(16, [0, 0.06, 0], [13.8, 0.12, 8.2]);
    box(14, [0, 0.14, 0.25], [13.1, 0.08, 7.45]);
    box(13, [-2.4, 0.2, -0.65], [6.3, 0.1, 2.6]);
    box(15, [3.7, 0.2, 1.55], [4.3, 0.1, 2.25]);
    fenceLine('z', 3.82, -6.7, 6.7, 1.15);
    fenceLine('x', -6.72, -3.8, 2.7, 1.15);
    fenceLine('x', 6.72, -3.8, 2.7, 1.15);
    for (let i = 0; i < 7; i++) {
      const x = -5.0 + i * 1.55;
      box(19, [x, 0.62, -1.75 + (i % 2) * 1.2], [0.18, 0.82, 0.18], [0, 0, (i % 2 ? 1 : -1) * 0.27]);
      box(18, [x + 0.16, 0.55, -1.7 + (i % 2) * 1.2], [0.35, 0.3, 0.26], [0.1, 0.3, 0.2]);
    }
    box(17, [-4.9, 0.85, -3.72], [1.25, 1.45, 0.13]);
    box(11, [-4.9, 1.15, -3.62], [0.95, 0.38, 0.05]);
  } else if (name === 'garden_lot') {
    // A small community garden creates a softer break in the row of buildings.
    box(14, [0, 0.07, 0], [12.8, 0.14, 8.1]);
    box(15, [0, 0.17, 0], [12.25, 0.08, 7.55]);
    fenceLine('z', 3.78, -6.1, 6.1, 1.0);
    fenceLine('x', -6.12, -3.8, 3.65, 1.0);
    fenceLine('x', 6.12, -3.8, 3.65, 1.0);
    for (const x of [-3.6, 0, 3.6]) {
      box(17, [x, 0.38, -0.75], [2.6, 0.46, 2.0]);
      box(16, [x, 0.64, -0.75], [2.35, 0.16, 1.75]);
      for (let row = 0; row < 2; row++) for (let col = 0; col < 4; col++) {
        box((row + col) % 2 ? 19 : 18, [x - 0.82 + col * 0.53, 0.88, -1.2 + row * 0.82], [0.28, 0.28, 0.28]);
      }
    }
    tree(4.8, 2.3, 0.88);
    shrub(-4.9, 2.5, 0.85, 18);
    box(17, [-4.9, 0.52, -3.55], [1.7, 0.9, 0.18]);
    box(11, [-4.9, 0.55, -3.68], [1.3, 0.52, 0.06]);
  } else if (name === 'depot_workshop') {
    // A compact rail workshop with broad sliding doors, clerestory windows and a slate roof.
    box(8, [0, 3.45, 0], [15.5, 6.9, 8.4]);
    box(7, [0, 0.45, -4.24], [15.65, 0.9, 0.22]);
    gableFaces(8, 7.75, -4.2, 6.8, 8.7);
    gableFaces(8, 7.75, 4.2, 6.8, 8.7);
    roof(15.5, 8.9, 6.8, 8.7, 4.2, 20);
    for (const x of [-4.5, 1.5]) {
      box(20, [x, 2.25, -4.38], [4.7, 4.2, 0.18]);
      box(6, [x, 2.25, -4.5], [4.35, 3.85, 0.06]);
      for (let y = 0.45; y < 4; y += 0.48) box(12, [x, y, -4.55], [4.24, 0.08, 0.06]);
      box(2, [x - 2.42, 2.25, -4.45], [0.16, 4.35, 0.22]);
      box(2, [x + 2.42, 2.25, -4.45], [0.16, 4.35, 0.22]);
    }
    for (const x of [-6.4, 6.4]) {
      box(2, [x, 3.35, -4.32], [0.24, 6.75, 0.28]);
      windowFront(x, 5.65, -4.35, 1.3, 0.8, 20);
    }
    box(10, [0, 7.85, -4.45], [3.7, 0.32, 0.72]);
    box(11, [0, 8.05, -4.47], [3.25, 0.11, 0.58]);
  } else if (name === 'depot_freight_shed') {
    // Long freight shed with loading bays, stone plinth and a ribbed industrial roof.
    box(7, [0, 3.45, 0], [20, 6.9, 8.5]);
    box(12, [0, 0.42, -4.32], [20.15, 0.84, 0.24]);
    roof(20, 9.0, 6.9, 8.35, 4.25, 4);
    for (const x of [-6.1, 0, 6.1]) {
      box(20, [x, 2.15, -4.42], [4.45, 4.1, 0.2]);
      box(6, [x, 2.15, -4.56], [4.12, 3.85, 0.06]);
      for (let y = 0.35; y < 4.15; y += 0.52) box(12, [x, y, -4.61], [4.02, 0.09, 0.06]);
      box(2, [x - 2.32, 2.15, -4.5], [0.18, 4.22, 0.2]);
      box(2, [x + 2.32, 2.15, -4.5], [0.18, 4.22, 0.2]);
      box(21, [x, 4.5, -4.55], [4.55, 0.28, 0.34]);
    }
    for (const x of [-8.8, -4.4, 4.4, 8.8]) box(2, [x, 3.35, -4.38], [0.2, 6.65, 0.25]);
    box(20, [0, 7.75, -4.5], [4.1, 0.42, 0.52]);
    box(11, [0, 7.77, -4.78], [3.7, 0.25, 0.06]);
  } else if (name === 'depot_signal_hut') {
    // A small signal cabin raised above the service path, with a simple green pitched roof.
    box(0, [0, 2.1, 0], [8.2, 4.2, 5.5]);
    box(12, [0, 0.32, -2.8], [8.35, 0.64, 0.2]);
    gableFaces(0, 4.1, -2.75, 4.1, 5.85);
    gableFaces(0, 4.1, 2.75, 4.1, 5.85);
    roof(8.2, 6.1, 4.1, 5.85, 2.75, 8);
    for (const x of [-2.35, 2.35]) windowFront(x, 2.85, -2.92, 1.25, 1.25, 2);
    box(2, [0, 0.98, -2.91], [1.15, 1.96, 0.18]);
    box(11, [0, 5.28, -3.05], [2.8, 0.34, 0.55]);
    box(20, [0, 5.3, -3.35], [2.45, 0.17, 0.06]);
    for (const x of [-3.75, 3.75]) box(2, [x, 2.1, -2.84], [0.2, 4.1, 0.24]);
    box(20, [3.1, 6.25, 0], [0.12, 0.9, 0.12]);
    box(20, [3.1, 6.68, 0], [0.85, 0.12, 0.12]);
  } else if (name === 'depot_water_tower') {
    // A box-built water tank on a braced steel frame keeps the low-poly silhouette readable.
    for (const x of [-2.1, 2.1]) for (const z of [-2.1, 2.1]) {
      box(20, [x, 4.05, z], [0.28, 7.8, 0.28]);
      box(20, [x * 0.76, 0.9, z], [0.12, 1.3, 0.12], [0, 0, x < 0 ? -0.48 : 0.48]);
    }
    for (const y of [1.25, 4.25, 7.65]) box(20, [0, y, 0], [5.1, 0.22, 5.1]);
    box(20, [0, 9.1, 0], [5.3, 3.0, 5.3]);
    box(21, [0, 10.68, 0], [5.5, 0.26, 5.5]);
    box(20, [0, 10.98, 0], [4.9, 0.38, 4.9]);
    box(11, [0, 9.25, -2.72], [2.0, 0.48, 0.08]);
    box(2, [0, 9.25, -2.78], [1.3, 0.16, 0.06]);
    box(20, [0, 11.56, 0], [0.22, 0.9, 0.22]);
  } else if (name === 'depot_platform') {
    // A side platform with a modest canopy, bench, sign and a safe stone edge.
    box(13, [0, 0.22, 0], [16, 0.44, 4.0]);
    box(12, [0, 0.49, -1.78], [16, 0.16, 0.26]);
    box(21, [0, 4.15, 0.35], [15.2, 0.3, 3.4]);
    for (const x of [-6.8, -2.3, 2.3, 6.8]) box(20, [x, 2.18, 0.2], [0.2, 3.8, 0.2]);
    box(20, [0, 3.98, 0.2], [15.2, 0.22, 0.2]);
    box(20, [0, 3.92, 1.82], [15.2, 0.2, 0.16]);
    box(2, [-3.7, 1.25, 0.4], [2.8, 0.18, 0.78]);
    box(2, [-4.8, 1.0, 0.4], [0.16, 0.6, 0.7]);
    box(2, [-2.6, 1.0, 0.4], [0.16, 0.6, 0.7]);
    box(10, [4.35, 2.5, 0.2], [2.4, 1.05, 0.18]);
    box(11, [4.35, 2.55, 0.08], [2.08, 0.74, 0.07]);
    box(20, [4.35, 3.25, 0.2], [0.12, 0.52, 0.12]);
    for (const x of [-7.5, 7.5]) box(21, [x, 0.85, -1.82], [0.15, 0.58, 0.15]);
  } else {
    throw new Error(`unknown asset ${name}`);
  }
  // Match the existing scenery convention: facades face local +Z so the runtime's
  // side placement rotation turns them toward the tracks on both sides.
  for (const bucket of buckets) {
    for (let i = 0; i < bucket.p.length; i += 3) {
      bucket.p[i] = -bucket.p[i];
      bucket.p[i + 2] = -bucket.p[i + 2];
      bucket.n[i] = -bucket.n[i];
      bucket.n[i + 2] = -bucket.n[i + 2];
    }
  }
  return { name, buckets };
}

function packModel(model) {
  const binParts = [], views = [], accessors = [], primitives = [];
  let offset = 0;
  for (let mi = 0; mi < model.buckets.length; mi++) {
    const b = model.buckets[mi];
    if (!b.i.length) continue;
    const pbuf = Buffer.alloc(b.p.length * 4);
    const nbuf = Buffer.alloc(b.n.length * 4);
    const ibuf = Buffer.alloc(b.i.length * 2);
    for (let i = 0; i < b.p.length; i++) pbuf.writeFloatLE(b.p[i], i * 4);
    for (let i = 0; i < b.n.length; i++) nbuf.writeFloatLE(b.n[i], i * 4);
    for (let i = 0; i < b.i.length; i++) ibuf.writeUInt16LE(b.i[i], i * 2);
    const posView = views.length; views.push({ buffer: 0, byteOffset: offset, byteLength: pbuf.length, target: 34962 }); binParts.push(pbuf); offset += pbuf.length;
    const pos = accessors.length; const xs = [], ys = [], zs = [];
    for (let i = 0; i < b.p.length; i += 3) { xs.push(b.p[i]); ys.push(b.p[i + 1]); zs.push(b.p[i + 2]); }
    accessors.push({ bufferView: posView, componentType: 5126, count: b.p.length / 3, type: 'VEC3', min: [Math.min(...xs), Math.min(...ys), Math.min(...zs)], max: [Math.max(...xs), Math.max(...ys), Math.max(...zs)] });
    const normView = views.length; views.push({ buffer: 0, byteOffset: offset, byteLength: nbuf.length, target: 34962 }); binParts.push(nbuf); offset += nbuf.length;
    const norm = accessors.length; accessors.push({ bufferView: normView, componentType: 5126, count: b.n.length / 3, type: 'VEC3' });
    offset = align4(offset);
    const idxView = views.length; views.push({ buffer: 0, byteOffset: offset, byteLength: ibuf.length, target: 34963 }); binParts.push(ibuf); offset += ibuf.length;
    const indices = accessors.length; accessors.push({ bufferView: idxView, componentType: 5123, count: b.i.length, type: 'SCALAR', min: [0], max: [Math.max(...b.i)] });
    primitives.push({ attributes: { POSITION: pos, NORMAL: norm }, indices, material: mi, mode: 4 });
  }
  const bin = Buffer.alloc(align4(offset));
  let cursor = 0;
  for (const part of binParts) { part.copy(bin, cursor); cursor = align4(cursor + part.length); }
  return {
    json: {
      asset: { version: '2.0', generator: 'Subway Run neighbourhood asset builder' },
      scene: 0, scenes: [{ name: 'Scene', nodes: [0] }],
      nodes: [{ name: model.name, mesh: 0 }],
      meshes: [{ name: model.name, primitives }],
      materials: materials.map(([name, color]) => ({ name, pbrMetallicRoughness: { baseColorFactor: color, metallicFactor: 0, roughnessFactor: 0.86 } })),
      accessors, bufferViews: views, buffers: [{ byteLength: bin.length }],
    }, bin,
  };
}

function writeGlb(path, json, bin) {
  const jsonBytes = Buffer.from(JSON.stringify(json));
  const jsonChunk = Buffer.alloc(align4(jsonBytes.length), 0x20); jsonBytes.copy(jsonChunk);
  const binChunk = Buffer.alloc(align4(bin.length)); bin.copy(binChunk);
  const total = 12 + 8 + jsonChunk.length + 8 + binChunk.length;
  const out = Buffer.alloc(total);
  out.writeUInt32LE(0x46546c67, 0); out.writeUInt32LE(2, 4); out.writeUInt32LE(total, 8);
  out.writeUInt32LE(jsonChunk.length, 12); out.writeUInt32LE(0x4e4f534a, 16); jsonChunk.copy(out, 20);
  const binHeader = 20 + jsonChunk.length;
  out.writeUInt32LE(binChunk.length, binHeader); out.writeUInt32LE(0x004e4942, binHeader + 4); binChunk.copy(out, binHeader + 8);
  writeFileSync(path, out);
}

function readGlb(path) {
  const file = readFileSync(path);
  const jsonLength = file.readUInt32LE(12);
  const json = JSON.parse(file.subarray(20, 20 + jsonLength).toString());
  const binHeader = 20 + jsonLength;
  const binLength = file.readUInt32LE(binHeader);
  return { json, bin: file.subarray(binHeader + 8, binHeader + 8 + binLength) };
}

function readFloatAccessor(target, index, components) {
  const accessor = target.json.accessors[index];
  const view = target.json.bufferViews[accessor.bufferView];
  if (accessor.componentType !== 5126 || accessor.type !== `VEC${components}`) {
    throw new Error(`Expected a float VEC${components} accessor`);
  }
  const start = (view.byteOffset || 0) + (accessor.byteOffset || 0);
  const stride = view.byteStride || components * 4;
  const values = new Float32Array(accessor.count * components);
  for (let i = 0; i < accessor.count; i++) {
    for (let c = 0; c < components; c++) values[i * components + c] = target.bin.readFloatLE(start + i * stride + c * 4);
  }
  return values;
}

function appendFloatAccessor(target, values, components, includeBounds = false) {
  const offset = align4(target.bin.length);
  const data = Buffer.alloc(values.length * 4);
  for (let i = 0; i < values.length; i++) data.writeFloatLE(values[i], i * 4);
  const combined = Buffer.alloc(offset + data.length);
  target.bin.copy(combined, 0);
  data.copy(combined, offset);
  target.bin = combined;
  const bufferView = target.json.bufferViews.length;
  target.json.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: data.length, target: 34962 });
  const accessor = { bufferView, componentType: 5126, count: values.length / components, type: `VEC${components}` };
  if (includeBounds) {
    accessor.min = Array.from({ length: components }, (_, c) => Math.min(...values.filter((_, i) => i % components === c)));
    accessor.max = Array.from({ length: components }, (_, c) => Math.max(...values.filter((_, i) => i % components === c)));
  }
  const index = target.json.accessors.length;
  target.json.accessors.push(accessor);
  return index;
}

function appendHouseVariant(target, sourceName, name, scale, tint) {
  const sourceNode = target.json.nodes.find((node) => node.name === sourceName);
  if (!sourceNode || sourceNode.mesh === undefined) throw new Error(`Missing source house ${sourceName}`);
  const sourceMesh = target.json.meshes[sourceNode.mesh];
  const materialsBySource = new Map();
  const primitives = sourceMesh.primitives.map((sourcePrimitive) => {
    const attributes = { ...sourcePrimitive.attributes };
    const positions = readFloatAccessor(target, attributes.POSITION, 3);
    for (let i = 0; i < positions.length; i += 3) {
      positions[i] *= scale[0];
      positions[i + 1] *= scale[1];
      positions[i + 2] *= scale[2];
    }
    attributes.POSITION = appendFloatAccessor(target, positions, 3, true);
    if (attributes.NORMAL !== undefined) {
      const normals = readFloatAccessor(target, attributes.NORMAL, 3);
      for (let i = 0; i < normals.length; i += 3) {
        const x = normals[i] / scale[0], y = normals[i + 1] / scale[1], z = normals[i + 2] / scale[2];
        const length = Math.hypot(x, y, z) || 1;
        normals[i] = x / length; normals[i + 1] = y / length; normals[i + 2] = z / length;
      }
      attributes.NORMAL = appendFloatAccessor(target, normals, 3);
    }
    const primitive = { ...sourcePrimitive, attributes };
    if (sourcePrimitive.material !== undefined) {
      if (!materialsBySource.has(sourcePrimitive.material)) {
        const original = target.json.materials[sourcePrimitive.material];
        const material = JSON.parse(JSON.stringify(original));
        const pbr = material.pbrMetallicRoughness ||= {};
        const base = pbr.baseColorFactor || [1, 1, 1, 1];
        pbr.baseColorFactor = base.map((value, channel) => channel === 3 ? value : Math.min(1, value * tint[channel]));
        material.name = `${original.name || sourceName} ${name}`;
        materialsBySource.set(sourcePrimitive.material, target.json.materials.length);
        target.json.materials.push(material);
      }
      primitive.material = materialsBySource.get(sourcePrimitive.material);
    }
    return primitive;
  });
  const mesh = target.json.meshes.length;
  target.json.meshes.push({ name, primitives });
  const node = target.json.nodes.length;
  target.json.nodes.push({ name, mesh });
  target.json.scenes[0].nodes.push(node);
  target.json.buffers[0].byteLength = target.bin.length;
}

function writeSourceVariant(sourceName, name, scale, tint) {
  const { json, bin } = readGlb(`${SOURCE_DIR}/${sourceName}.glb`);
  const rootNodes = [...json.scenes[0].nodes];
  const wrapper = json.nodes.length;
  json.nodes.push({ name: `${name}_variant`, scale, children: rootNodes });
  json.scenes[0].nodes = [wrapper];
  for (const material of json.materials || []) {
    const pbr = material.pbrMetallicRoughness ||= {};
    const base = pbr.baseColorFactor || [1, 1, 1, 1];
    pbr.baseColorFactor = base.map((value, channel) => channel === 3 ? value : Math.min(1, value * tint[channel]));
    material.name = `${material.name || sourceName} ${name}`;
  }
  writeGlb(`${SOURCE_DIR}/${name}.glb`, json, bin);
}

function appendModel(target, source) {
  const baseView = target.json.bufferViews.length;
  const baseAccessor = target.json.accessors.length;
  const baseMaterial = target.json.materials.length;
  const baseMesh = target.json.meshes.length;
  const baseNode = target.json.nodes.length;
  const binOffset = align4(target.bin.length);
  const combined = Buffer.alloc(binOffset + source.bin.length);
  target.bin.copy(combined, 0); source.bin.copy(combined, binOffset);
  target.bin = combined;
  for (const view of source.json.bufferViews) target.json.bufferViews.push({ ...view, buffer: 0, byteOffset: (view.byteOffset || 0) + binOffset });
  for (const accessor of source.json.accessors) target.json.accessors.push({ ...accessor, bufferView: accessor.bufferView + baseView });
  for (const mat of source.json.materials) target.json.materials.push(mat);
  for (const mesh of source.json.meshes) target.json.meshes.push({ ...mesh, primitives: mesh.primitives.map((p) => ({
    ...p,
    attributes: Object.fromEntries(Object.entries(p.attributes).map(([key, value]) => [key, value + baseAccessor])),
    indices: p.indices + baseAccessor,
    material: p.material + baseMaterial,
  })) });
  for (const node of source.json.nodes) target.json.nodes.push({ ...node, mesh: node.mesh === undefined ? undefined : node.mesh + baseMesh });
  target.json.scenes[0].nodes.push(baseNode);
  target.json.buffers[0].byteLength = target.bin.length;
}

function stripGeneratedModels(target) {
  const firstNode = target.json.nodes.findIndex((n) => n.name === 'house6');
  if (firstNode < 0) return;
  const firstMesh = target.json.meshes.findIndex((m) => m.name === 'house6');
  const firstAccessor = target.json.meshes[firstMesh].primitives[0].attributes.POSITION;
  const firstView = target.json.accessors[firstAccessor].bufferView;
  const start = target.json.bufferViews[firstView].byteOffset || 0;
  const firstMaterial = target.json.materials.findIndex((m) => m.name === materials[0][0]);
  if (firstMesh < 0 || firstMaterial < 0) throw new Error('Could not find the generated scenery boundary');
  target.json.nodes = target.json.nodes.slice(0, firstNode);
  target.json.meshes = target.json.meshes.slice(0, firstMesh);
  target.json.accessors = target.json.accessors.slice(0, firstAccessor);
  target.json.bufferViews = target.json.bufferViews.slice(0, firstView);
  target.json.materials = target.json.materials.slice(0, firstMaterial);
  target.json.scenes[0].nodes = target.json.scenes[0].nodes.filter((i) => i < firstNode);
  target.bin = target.bin.subarray(0, start);
  target.json.buffers[0].byteLength = target.bin.length;
}

mkdirSync(SOURCE_DIR, { recursive: true });
// Keep source GLBs and runtime scenery aligned: each variant keeps the source model's
// textures and details, with only a small silhouette and palette adjustment.
const variants = [
  ['house1', 'house6', [1.06, 1, 0.97], [1.04, 1.01, 0.94]],
  ['house3', 'house7', [0.95, 1, 1.08], [0.94, 1.02, 1.05]],
  ['house4', 'house8', [1.08, 1, 0.94], [1.03, 0.98, 0.94]],
  ['house2', 'house9', [0.96, 1, 1.06], [0.94, 1.02, 1.04]],
  ['house5', 'house10', [1.05, 1, 0.94], [1.04, 0.96, 0.88]],
  ['house1', 'house11', [0.94, 1, 1.08], [0.92, 1.04, 1.02]],
  ['house3', 'house12', [1.08, 1, 0.93], [1.02, 0.93, 0.90]],
  ['house4', 'house13', [0.96, 1, 1.08], [0.95, 1.04, 0.97]],
];
for (const [sourceName, name, scale, tint] of variants) {
  writeSourceVariant(sourceName, name, scale, tint);
}

const models = ['vacant_lot', 'garden_lot', 'depot_workshop', 'depot_freight_shed', 'depot_signal_hut', 'depot_water_tower', 'depot_platform'];
for (const name of models) {
  const { json, bin } = packModel(asset(name));
  writeGlb(`${SOURCE_DIR}/${name}.glb`, json, bin);
}

const runtime = readGlb(SCENERY);
stripGeneratedModels(runtime);
for (const [sourceName, name, scale, tint] of variants) {
  appendHouseVariant(runtime, sourceName, name, scale, tint);
}
for (const name of models) appendModel(runtime, readGlb(`${SOURCE_DIR}/${name}.glb`));
writeGlb(SCENERY, runtime.json, runtime.bin);
console.log(`Created 8 style-matched house variants, 2 open spaces, and 5 depot GLBs in ${SCENERY}`);
