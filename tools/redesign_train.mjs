// Rebuild the source train as a closed, boxy commuter carriage and replace the
// train mesh inside the runtime core.glb without disturbing the runner/animation.
// usage: node tools/redesign_train.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const SOURCE = 'art/source-glb/train.glb';
const CORE = 'public/assets/core.glb';

const palette = [
  { name: 'Cool silver body', color: [0.7, 0.76, 0.8, 1], roughness: 0.48, metallic: 0.14 },
  { name: 'Graphite roof', color: [0.085, 0.115, 0.15, 1], roughness: 0.68, metallic: 0.08 },
  { name: 'Deep charcoal undercarriage', color: [0.035, 0.05, 0.068, 1], roughness: 0.84 },
  { name: 'Deep navy window band', color: [0.012, 0.045, 0.078, 1], roughness: 0.34, metallic: 0.12 },
  { name: 'Blue tinted glass', color: [0.075, 0.39, 0.57, 1], roughness: 0.24, metallic: 0.14 },
  { name: 'Signal orange stripe', color: [1, 0.27, 0.055, 1], roughness: 0.5, metallic: 0.08 },
  { name: 'Bright silver trim', color: [0.92, 0.95, 0.97, 1], roughness: 0.45, metallic: 0.1 },
  { name: 'Wheel metal', color: [0.24, 0.3, 0.34, 1], roughness: 0.62, metallic: 0.32 },
  { name: 'Warm headlights', color: [1, 0.88, 0.48, 1], roughness: 0.3, metallic: 0.04 },
  { name: 'Silver blue doors', color: [0.42, 0.55, 0.63, 1], roughness: 0.5, metallic: 0.08 },
];
const parts = palette.map(() => ({ p: [], n: [], i: [] }));

function tri(bucket, points, normals) {
  const base = bucket.p.length / 3;
  for (let k = 0; k < 3; k++) {
    bucket.p.push(...points[k]);
    bucket.n.push(...normals[k]);
    bucket.i.push(base + k);
  }
}

function addBox(mat, center, size) {
  const [x, y, z] = center;
  const [hx, hy, hz] = size.map((v) => v / 2);
  const faces = [
    { n: [1, 0, 0], v: [[x + hx, y - hy, z - hz], [x + hx, y + hy, z - hz], [x + hx, y + hy, z + hz], [x + hx, y - hy, z + hz]] },
    { n: [-1, 0, 0], v: [[x - hx, y - hy, z + hz], [x - hx, y + hy, z + hz], [x - hx, y + hy, z - hz], [x - hx, y - hy, z - hz]] },
    { n: [0, 1, 0], v: [[x - hx, y + hy, z - hz], [x - hx, y + hy, z + hz], [x + hx, y + hy, z + hz], [x + hx, y + hy, z - hz]] },
    { n: [0, -1, 0], v: [[x - hx, y - hy, z + hz], [x - hx, y - hy, z - hz], [x + hx, y - hy, z - hz], [x + hx, y - hy, z + hz]] },
    { n: [0, 0, 1], v: [[x + hx, y - hy, z + hz], [x + hx, y + hy, z + hz], [x - hx, y + hy, z + hz], [x - hx, y - hy, z + hz]] },
    { n: [0, 0, -1], v: [[x - hx, y - hy, z - hz], [x - hx, y + hy, z - hz], [x + hx, y + hy, z - hz], [x + hx, y - hy, z - hz]] },
  ];
  const b = parts[mat];
  for (const f of faces) {
    tri(b, [f.v[0], f.v[1], f.v[2]], [f.n, f.n, f.n]);
    tri(b, [f.v[0], f.v[2], f.v[3]], [f.n, f.n, f.n]);
  }
}

function roundedProfile(halfWidth, bottom, top, radius, segments = 12) {
  const corners = [
    [halfWidth - radius, top - radius, 0],
    [-halfWidth + radius, top - radius, Math.PI / 2],
    [-halfWidth + radius, bottom + radius, Math.PI],
    [halfWidth - radius, bottom + radius, Math.PI * 1.5],
  ];
  const points = [], normals = [];
  for (const [cx, cy, start] of corners) {
    for (let i = 0; i <= segments; i++) {
      const a = start + (Math.PI / 2) * i / segments;
      points.push([cx + Math.cos(a) * radius, cy + Math.sin(a) * radius]);
      normals.push([Math.cos(a), Math.sin(a), 0]);
    }
  }
  return { points, normals };
}

function addRoundedSolid(sections, material, segments = 12) {
  const b = parts[material];
  const rings = sections.map((s) => ({
    z: s.z,
    ...roundedProfile(s.halfWidth, s.bottom, s.top, s.radius, segments),
  }));
  const count = rings[0].points.length;
  for (let r = 0; r < rings.length; r++) {
    const ring = rings[r];
    const before = rings[Math.max(0, r - 1)], after = rings[Math.min(rings.length - 1, r + 1)];
    const dz = after.z - before.z || 1;
    ring.surfaceNormals = ring.points.map((point, i) => {
      const radial = ring.normals[i];
      const dxDz = (after.points[i][0] - before.points[i][0]) / dz;
      const dyDz = (after.points[i][1] - before.points[i][1]) / dz;
      const n = [radial[0], radial[1], -(radial[0] * dxDz + radial[1] * dyDz)];
      const length = Math.hypot(...n) || 1;
      return n.map((v) => v / length);
    });
  }
  for (let r = 0; r < rings.length - 1; r++) {
    const a = rings[r], c = rings[r + 1];
    for (let i = 0; i < count; i++) {
      const j = (i + 1) % count;
      const p00 = [a.points[i][0], a.points[i][1], a.z];
      const p01 = [a.points[j][0], a.points[j][1], a.z];
      const p10 = [c.points[i][0], c.points[i][1], c.z];
      const p11 = [c.points[j][0], c.points[j][1], c.z];
      tri(b, [p00, p01, p11], [a.surfaceNormals[i], a.surfaceNormals[j], c.surfaceNormals[j]]);
      tri(b, [p00, p11, p10], [a.surfaceNormals[i], c.surfaceNormals[j], c.surfaceNormals[i]]);
    }
  }
  for (const [index, sign] of [[0, -1], [rings.length - 1, 1]]) {
    const ring = rings[index], section = sections[index];
    const center = [0, (section.bottom + section.top) / 2, ring.z];
    for (let i = 0; i < count; i++) {
      const j = (i + 1) % count;
      const p0 = [ring.points[i][0], ring.points[i][1], ring.z];
      const p1 = [ring.points[j][0], ring.points[j][1], ring.z];
      const normal = [0, 0, sign];
      tri(b, sign > 0 ? [center, p0, p1] : [center, p1, p0], [normal, normal, normal]);
    }
  }
}

function addWheel(side, z) {
  const b = parts[2];
  const cx = side * 1.055, cy = 0.31, radius = 0.235, half = 0.075, segs = 16;
  const rings = [];
  for (const x of [cx - half, cx + half]) {
    rings.push(Array.from({ length: segs }, (_, j) => {
      const a = j * Math.PI * 2 / segs;
      return [x, cy + Math.cos(a) * radius, z + Math.sin(a) * radius];
    }));
  }
  const nx = side;
  for (let j = 0; j < segs; j++) {
    const k = (j + 1) % segs;
    const radialA = [0, Math.cos(j * Math.PI * 2 / segs), Math.sin(j * Math.PI * 2 / segs)];
    const radialB = [0, Math.cos(k * Math.PI * 2 / segs), Math.sin(k * Math.PI * 2 / segs)];
    const a = rings[0][j], d = rings[0][k], c = rings[1][k], e = rings[1][j];
    // Outward winding for the tread surface.
    tri(b, [a, d, c], [radialA, radialB, radialB]);
    tri(b, [a, c, e], [radialA, radialB, radialA]);
    const leftCenter = [rings[0][j][0], cy, z];
    const rightCenter = [rings[1][j][0], cy, z];
    const leftPts = nx > 0 ? [leftCenter, rings[0][k], rings[0][j]] : [leftCenter, rings[0][j], rings[0][k]];
    const rightPts = nx > 0 ? [rightCenter, rings[1][j], rings[1][k]] : [rightCenter, rings[1][k], rings[1][j]];
    tri(b, leftPts, [[-1, 0, 0], [-1, 0, 0], [-1, 0, 0]]);
    tri(b, rightPts, [[1, 0, 0], [1, 0, 0], [1, 0, 0]]);
  }
  // A small steel hub is a short cylinder layered over the outer wheel face.
  const hub = parts[7], hRadius = 0.09, hHalf = 0.009, hx = side * 1.13;
  const hCenter = [hx + side * hHalf, cy, z];
  for (let j = 0; j < segs; j++) {
    const a = j * Math.PI * 2 / segs, an = (j + 1) * Math.PI * 2 / segs;
    const p0 = [hCenter[0], cy, z];
    const p1 = [hCenter[0], cy + Math.cos(a) * hRadius, z + Math.sin(a) * hRadius];
    const p2 = [hCenter[0], cy + Math.cos(an) * hRadius, z + Math.sin(an) * hRadius];
    const pts = side > 0 ? [p0, p1, p2] : [p0, p2, p1];
    const n = [side, 0, 0];
    tri(hub, pts, [n, n, n]);
  }
}

// Closed commuter-car shell: softened corners and tapered cab ends give it a
// familiar train profile without changing the game's 2.3 x 3.4 x 6.74 m envelope.
const hull = [
  { z: -3.34, halfWidth: 0.9, bottom: 0.48, top: 2.84, radius: 0.2 },
  { z: -3.27, halfWidth: 1.0, bottom: 0.46, top: 3.04, radius: 0.21 },
  { z: -3.15, halfWidth: 1.08, bottom: 0.44, top: 3.23, radius: 0.22 },
  { z: -2.98, halfWidth: 1.08, bottom: 0.44, top: 3.3, radius: 0.22 },
  { z: 2.98, halfWidth: 1.08, bottom: 0.44, top: 3.3, radius: 0.22 },
  { z: 3.15, halfWidth: 1.08, bottom: 0.44, top: 3.23, radius: 0.22 },
  { z: 3.27, halfWidth: 1.0, bottom: 0.46, top: 3.04, radius: 0.21 },
  { z: 3.34, halfWidth: 0.9, bottom: 0.48, top: 2.84, radius: 0.2 },
];
addRoundedSolid(hull, 0);
addBox(2, [0, 0.26, 0], [1.92, 0.46, 6.25]);

// Rounded graphite roof, inset from the body sides and capped at both ends.
addRoundedSolid([
  { z: -3.1, halfWidth: 0.78, bottom: 3.18, top: 3.4, radius: 0.1 },
  { z: -3.02, halfWidth: 0.92, bottom: 3.18, top: 3.4, radius: 0.11 },
  { z: 3.02, halfWidth: 0.92, bottom: 3.18, top: 3.4, radius: 0.11 },
  { z: 3.1, halfWidth: 0.78, bottom: 3.18, top: 3.4, radius: 0.1 },
], 1);

// Dark continuous window band, individual blue windows and paired sliding doors.
for (const outward of [-1, 1]) {
  const bandFace = outward * 1.12;
  const glassFace = outward * 1.15;
  addBox(3, [outward * 1.08, 2.52, 0], [0.08, 0.82, 5.78]);
  for (const z of [-2.45, -0.52, 0.52, 2.45]) {
    addBox(4, [glassFace - outward * 0.015, 2.52, z], [0.03, 0.56, 0.78]);
    addBox(6, [glassFace - outward * 0.015, 2.84, z], [0.03, 0.025, 0.8]);
  }
  for (const z of [-1.5, 1.5]) {
    const doorFrameX = bandFace - outward * 0.02;
    addBox(3, [doorFrameX, 1.67, z - 0.39], [0.08, 2.04, 0.035]);
    addBox(3, [doorFrameX, 1.67, z + 0.39], [0.08, 2.04, 0.035]);
    addBox(3, [doorFrameX, 0.65, z], [0.08, 0.035, 0.82]);
    addBox(3, [doorFrameX, 2.69, z], [0.08, 0.035, 0.82]);
    addBox(9, [bandFace - outward * 0.01, 1.67, z], [0.05, 1.94, 0.72]);
    addBox(4, [glassFace - outward * 0.015, 2.34, z - 0.13], [0.03, 0.54, 0.22]);
    addBox(4, [glassFace - outward * 0.015, 2.34, z + 0.13], [0.03, 0.54, 0.22]);
    addBox(3, [glassFace - outward * 0.01, 2.34, z], [0.02, 0.54, 0.035]);
    addBox(6, [glassFace - outward * 0.015, 1.25, z], [0.03, 0.06, 0.08]);
    addBox(3, [glassFace - outward * 0.01, 1.65, z], [0.02, 1.86, 0.035]);
  }
  // Orange safety stripe and a slim silver sill follow the rounded side shell.
  addBox(5, [outward * 1.1, 1.08, 0], [0.08, 0.12, 6.0]);
  addBox(6, [outward * 1.105, 0.91, 0], [0.05, 0.035, 5.96]);
  // Two bogies with visible low-profile wheels per side.
  for (const z of [-2.45, -1.65, 1.65, 2.45]) addWheel(outward, z);
}

// Both cab ends have a windshield, orange lower fascia and framed lamps.
for (const end of [-1, 1]) {
  const shellEnd = end * 3.34;
  const frameFace = end * 3.36;
  const detailFace = end * 3.37;
  addBox(5, [0, 0.92, end * 3.35], [1.72, 0.62, 0.04]);
  addBox(3, [0, 2.28, shellEnd + end * 0.01], [1.28, 0.78, 0.02]);
  addBox(4, [0, 2.3, end * 3.365], [1.08, 0.58, 0.01]);
  for (const x of [-0.65, 0.65]) {
    addBox(3, [x, 1.08, frameFace], [0.36, 0.3, 0.02]);
    addBox(8, [x, 1.08, detailFace - end * 0.005], [0.28, 0.22, 0.01]);
  }
}

function buildSourceGlb() {
  const chunks = [], bufferViews = [], accessors = [];
  let byteOffset = 0;
  const append = (data, target) => {
    const pad = (4 - (byteOffset % 4)) % 4;
    if (pad) { chunks.push(Buffer.alloc(pad)); byteOffset += pad; }
    const bytes = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
    const view = bufferViews.length;
    bufferViews.push({ buffer: 0, byteOffset, byteLength: bytes.length, target });
    chunks.push(bytes); byteOffset += bytes.length;
    return view;
  };
  const primitives = [];
  parts.forEach((part, material) => {
    if (!part.i.length) return;
    const positions = new Float32Array(part.p), normals = new Float32Array(part.n), indices = new Uint32Array(part.i);
    const pView = append(positions, 34962), nView = append(normals, 34962), iView = append(indices, 34963);
    const count = positions.length / 3;
    const xs = [], ys = [], zs = [];
    for (let i = 0; i < positions.length; i += 3) { xs.push(positions[i]); ys.push(positions[i + 1]); zs.push(positions[i + 2]); }
    const pAcc = accessors.length;
    accessors.push({ bufferView: pView, componentType: 5126, count, type: 'VEC3', min: [Math.min(...xs), Math.min(...ys), Math.min(...zs)], max: [Math.max(...xs), Math.max(...ys), Math.max(...zs)] });
    const nAcc = accessors.length;
    accessors.push({ bufferView: nView, componentType: 5126, count, type: 'VEC3' });
    const iAcc = accessors.length;
    accessors.push({ bufferView: iView, componentType: 5125, count: indices.length, type: 'SCALAR', min: [0], max: [count - 1] });
    primitives.push({ attributes: { POSITION: pAcc, NORMAL: nAcc }, indices: iAcc, material, mode: 4 });
  });
  const bin = Buffer.concat(chunks);
  const jsonObj = {
    asset: { version: '2.0', generator: 'Subway Surfers boxy train redesign' },
    scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: 'train', mesh: 0 }],
    meshes: [{ name: 'train', primitives }],
    materials: palette.map((m) => ({ name: m.name, pbrMetallicRoughness: { baseColorFactor: m.color, metallicFactor: m.metallic ?? 0, roughnessFactor: m.roughness }, doubleSided: true })),
    buffers: [{ byteLength: bin.length }], bufferViews, accessors,
  };
  return encodeGlb(jsonObj, bin);
}

function decodeGlb(buffer) {
  const jsonLength = buffer.readUInt32LE(12);
  const json = JSON.parse(buffer.subarray(20, 20 + jsonLength).toString());
  const binHeader = 20 + jsonLength;
  const binLength = buffer.readUInt32LE(binHeader);
  return { json, bin: buffer.subarray(binHeader + 8, binHeader + 8 + binLength) };
}

function encodeGlb(jsonObj, bin) {
  const paddedBin = Buffer.concat([bin, Buffer.alloc((4 - bin.length % 4) % 4)]);
  jsonObj.buffers = [{ byteLength: paddedBin.length }];
  let json = Buffer.from(JSON.stringify(jsonObj));
  json = Buffer.concat([json, Buffer.alloc((4 - json.length % 4) % 4, 0x20)]);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(12 + 8 + json.length + 8 + paddedBin.length, 8);
  const jsonHeader = Buffer.alloc(8); jsonHeader.writeUInt32LE(json.length, 0); jsonHeader.writeUInt32LE(0x4e4f534a, 4);
  const binHeader = Buffer.alloc(8); binHeader.writeUInt32LE(paddedBin.length, 0); binHeader.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([header, jsonHeader, json, binHeader, paddedBin]);
}

function patchRuntimeGlb(generated) {
  const original = decodeGlb(readFileSync(CORE));
  const fresh = decodeGlb(generated);
  const j = original.json, b = original.bin;
  const appended = [b];
  let offset = b.length;
  const viewOffset = j.bufferViews.length, accessorOffset = j.accessors.length;
  for (const view of fresh.json.bufferViews) {
    const pad = (4 - offset % 4) % 4;
    if (pad) { appended.push(Buffer.alloc(pad)); offset += pad; }
    const data = fresh.bin.subarray(view.byteOffset || 0, (view.byteOffset || 0) + view.byteLength);
    j.bufferViews.push({ ...view, buffer: 0, byteOffset: offset });
    appended.push(data); offset += data.length;
  }
  for (const acc of fresh.json.accessors) j.accessors.push({ ...acc, bufferView: acc.bufferView + viewOffset });
  const materialMap = fresh.json.materials.map((mat) => {
    const existing = j.materials.findIndex((candidate) => candidate.name === mat.name);
    if (existing >= 0) { j.materials[existing] = mat; return existing; }
    j.materials.push(mat);
    return j.materials.length - 1;
  });
  const primitives = fresh.json.meshes[0].primitives.map((p) => ({
    ...p,
    attributes: Object.fromEntries(Object.entries(p.attributes).map(([key, value]) => [key, value + accessorOffset])),
    indices: p.indices + accessorOffset,
    material: materialMap[p.material],
  }));
  j.meshes[0] = { name: 'train', primitives };
  j.nodes[0].name = 'train';
  const usedMaterials = new Set(j.meshes.flatMap((mesh) => mesh.primitives.map((primitive) => primitive.material).filter((index) => index !== undefined)));
  const keptMaterials = [];
  const materialRemap = new Map();
  j.materials.forEach((material, index) => {
    if (usedMaterials.has(index)) { materialRemap.set(index, keptMaterials.length); keptMaterials.push(material); }
  });
  for (const mesh of j.meshes) for (const primitive of mesh.primitives) {
    if (primitive.material !== undefined) primitive.material = materialRemap.get(primitive.material);
  }
  j.materials = keptMaterials;
  j.buffers = [{ byteLength: offset }];
  writeFileSync(CORE, encodeGlb(j, Buffer.concat(appended)));
}

const generated = buildSourceGlb();
writeFileSync(SOURCE, generated);
patchRuntimeGlb(generated);
const slim = spawnSync(process.execPath, ['tools/slim_glb.mjs', CORE], { stdio: 'inherit' });
if (slim.status !== 0) throw new Error('Failed to compact the updated runtime GLB');
console.log(`Wrote the redesigned enclosed train to ${SOURCE} and ${CORE}`);
