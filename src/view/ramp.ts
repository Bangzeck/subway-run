import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { OB } from '../config';
import { rampTexture } from './textures';

/** A steel access ramp with a grippy deck and narrow edge warnings. */
export function rampMesh() {
  const w = OB.ramp.halfW, L = OB.ramp.depth / 2, H = OB.ramp.yt;
  const angle = Math.atan2(H, 2 * L), slopeLength = Math.hypot(H, 2 * L);
  const group = new THREE.Group();
  group.name = 'ramp';

  // The dark triangular sides make the ramp read as a solid piece of rail hardware.
  const p = [
    [-w, 0, L], [w, 0, L], [-w, 0, -L], [w, 0, -L], [-w, H, -L], [w, H, -L],
  ];
  const sidePos: number[] = [];
  for (const triangle of [[0, 4, 2], [1, 3, 5], [2, 4, 5], [2, 5, 3], [0, 2, 3], [0, 3, 1]]) {
    for (const i of triangle) sidePos.push(...p[i]);
  }
  const sides = new THREE.BufferGeometry();
  sides.setAttribute('position', new THREE.Float32BufferAttribute(sidePos, 3));
  sides.computeVertexNormals();
  const sideMesh = new THREE.Mesh(sides, new THREE.MeshLambertMaterial({ color: 0x424b50, side: THREE.DoubleSide }));
  sideMesh.name = 'steel sides';
  group.add(sideMesh);

  // Grippy steel surface. The yellow-black pattern sits only along the two edges.
  const top = new THREE.BufferGeometry();
  top.setAttribute('position', new THREE.Float32BufferAttribute([
    ...p[0], ...p[1], ...p[5], ...p[0], ...p[5], ...p[4],
  ], 3));
  top.setAttribute('uv', new THREE.Float32BufferAttribute([
    0, 0, 1, 0, 1, 4, 0, 0, 1, 4, 0, 4,
  ], 2));
  top.computeVertexNormals();
  const deck = new THREE.Mesh(top, new THREE.MeshLambertMaterial({ map: rampTexture(), side: THREE.FrontSide }));
  deck.name = 'grip deck';
  group.add(deck);

  // Raised transverse ribs give the incline a practical anti-slip surface.
  const ribs: THREE.BufferGeometry[] = [];
  for (let t = 0.075; t < 0.98; t += 0.105) {
    const rib = new THREE.BoxGeometry(w * 2 - 0.27, 0.035, 0.075);
    rib.rotateX(angle);
    const y = H * t, z = L - 2 * L * t;
    const normalOffset = 0.018;
    rib.translate(0, y + Math.cos(angle) * normalOffset, z + Math.sin(angle) * normalOffset);
    ribs.push(rib);
  }
  const ribGeometry = mergeGeometries(ribs, false);
  if (ribGeometry) {
    const ribMesh = new THREE.Mesh(ribGeometry, new THREE.MeshLambertMaterial({ color: 0x333d42 }));
    ribMesh.name = 'anti-slip ribs';
    group.add(ribMesh);
    for (const rib of ribs) if (rib !== ribGeometry) rib.dispose();
  }

  // Low steel edge rails follow the incline and keep the ramp silhouette tidy.
  const rails: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const rail = new THREE.BoxGeometry(0.075, 0.09, slopeLength);
    rail.rotateX(angle);
    const offset = 0.055;
    rail.translate(side * (w - 0.065), H / 2 + Math.cos(angle) * offset, Math.sin(angle) * offset);
    rails.push(rail);
  }
  const railGeometry = mergeGeometries(rails, false);
  if (railGeometry) {
    const railMesh = new THREE.Mesh(railGeometry, new THREE.MeshLambertMaterial({ color: 0xb38a28 }));
    railMesh.name = 'safety edge rails';
    group.add(railMesh);
    for (const rail of rails) if (rail !== railGeometry) rail.dispose();
  }

  return group;
}
