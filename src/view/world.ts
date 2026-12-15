// The three.js scene. The runner stays at z = 0 and the world is drawn relative to it, so numbers stay small.
// Light count, materials and meshes are all made up front; play only moves instances.
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Instanced } from './pools';
import { Fx } from './fx';
import { PlayerView } from './player';
import { trackTexture, sleeperTexture, pavingTexture, groundTexture, skyTexture, updateSkyTexture, glowTexture, powerTexture, HORIZON } from './textures';
import { rampMesh } from './ramp';
import { LANE_W, laneX, CAR_LEN, CAR_GAP, TRAIN_LENGTH_SCALE, VIEW_AHEAD } from '../config';
import type { Sim } from '../sim/sim';
import type { SimEvent, PowerKind, Ob } from '../sim/types';
import { Rng } from '../sim/rng';
import { areaAt, areaTransitionAt, type AreaId } from './areas';

const m4 = new THREE.Matrix4();
const q = new THREE.Quaternion();
const e = new THREE.Euler();
const v = new THREE.Vector3();
const one = new THREE.Vector3(1, 1, 1);
const sc = new THREE.Vector3();
const TRAIN_TINTS = [new THREE.Color(1, 1, 1), new THREE.Color(0.7, 0.85, 1), new THREE.Color(1, 0.72, 0.66)];
const POWER_COLORS: Record<PowerKind, THREE.Color> = {
  magnet: new THREE.Color('#ff5a64'), shoes: new THREE.Color('#3ee08a'), double: new THREE.Color('#ffc23d'),
};
const LIGHT = new THREE.Color(1.0, 0.92, 0.65);
const LIGHT_RED = new THREE.Color(1.0, 0.25, 0.2);
const FLAT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
const GROUND_LEN = 540;
const SIDEWALK_IN = 3.9; // inner edge of the sidewalk from the track centre
const SIDEWALK_OUT = 7.4;
const SLEEPER_SPACING = 0.72;
const RAIL_OFFSET = 0.66;

function makeRailGeometry(length: number) {
  // Simple extruded rail section with a wide foot, narrow web and rounded-looking head.
  const profile: [number, number][] = [
    [-0.07, 0], [0.07, 0], [0.07, 0.025], [0.024, 0.025],
    [0.018, 0.078], [0.061, 0.078], [0.061, 0.125], [-0.061, 0.125],
    [-0.061, 0.078], [-0.018, 0.078], [-0.024, 0.025], [-0.07, 0.025],
  ];
  const half = length / 2;
  const vertices: number[] = [];
  const tri = (a: [number, number, number], b: [number, number, number], c: [number, number, number]) => vertices.push(...a, ...b, ...c);
  for (let i = 0; i < profile.length; i++) {
    const j = (i + 1) % profile.length;
    const [ax, ay] = profile[i], [bx, by] = profile[j];
    const a: [number, number, number] = [ax, ay, -half];
    const b: [number, number, number] = [bx, by, -half];
    const c: [number, number, number] = [bx, by, half];
    const d: [number, number, number] = [ax, ay, half];
    tri(a, b, c); tri(a, c, d);
    const center: [number, number, number] = [0, 0.06, -half];
    tri(center, b, a);
    const backCenter: [number, number, number] = [0, 0.06, half];
    const backCurrent: [number, number, number] = [ax, ay, half];
    const backNext: [number, number, number] = [bx, by, half];
    tri(backCenter, backCurrent, backNext);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.computeVertexNormals();
  return geometry;
}

interface House { type: number; side: number; d: number; len: number; depth: number }
interface AreaPalette {
  skyTop: string; skyMiddle: string; skyHorizon: string; fog: string;
  hemiSky: string; hemiGround: string; hemiIntensity: number;
  sun: string; sunIntensity: number; fogNear: number; fogFar: number;
}
const AREA_PALETTES: Record<AreaId, AreaPalette> = {
  city: {
    skyTop: '#3f8fe0', skyMiddle: '#8cc4f0', skyHorizon: '#ffd9b0', fog: '#f6dcc0',
    hemiSky: '#dcecff', hemiGround: '#8a7a62', hemiIntensity: 1.35,
    sun: '#fff1dc', sunIntensity: 2.1, fogNear: 40, fogFar: 180,
  },
  depot: {
    skyTop: '#556b8b', skyMiddle: '#b9a28e', skyHorizon: '#e8bd92', fog: '#c5a78f',
    hemiSky: '#d4d9df', hemiGround: '#665b50', hemiIntensity: 1.05,
    sun: '#ffe0b3', sunIntensity: 1.45, fogNear: 38, fogFar: 165,
  },
  night: {
    skyTop: '#071326', skyMiddle: '#172d52', skyHorizon: '#895d63', fog: '#35384e',
    hemiSky: '#8295c1', hemiGround: '#302d3a', hemiIntensity: 0.92,
    sun: '#9eb8f2', sunIntensity: 0.68, fogNear: 34, fogFar: 145,
  },
};
const cssColor = (a: string, b: string, mix: number) =>
  new THREE.Color(a).lerp(new THREE.Color(b), mix).getStyle(THREE.SRGBColorSpace);

export class World {
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  sun: THREE.DirectionalLight;
  private hemisphere: THREE.HemisphereLight;
  private sky: THREE.Texture;
  private fog: THREE.Fog;
  player: PlayerView;
  fx: Fx;
  private pools: Record<string, Instanced> = {};
  private coins: Instanced;
  private halos: Instanced;
  private powerCards: Record<PowerKind, Instanced>;
  private poles: Instanced;
  private scrollTex: THREE.Texture[] = [];
  private trackTies!: THREE.Group;
  private houses: Instanced[] = [];
  private houseSize: { len: number; depth: number }[] = [];
  private houseKind: ('building' | 'lot')[] = [];
  private houseArea: ('city' | 'depot')[] = [];
  private placed: House[] = [];
  private nextHouse = [0, 0];
  private rng = new Rng(99);
  private camY = 0;
  private shake = 0;
  private flash = 0;
  private aspect = 1;
  time = 0;

  constructor(core: GLTF, quality: { shadowSize: number }) {
    const s = this.scene;
    this.sky = skyTexture();
    s.background = this.sky;
    this.fog = new THREE.Fog(HORIZON, 40, 180);
    s.fog = this.fog;
    this.camera = new THREE.PerspectiveCamera(60, 1, 0.3, 260);
    // lights: fixed for the whole game
    this.hemisphere = new THREE.HemisphereLight(0xdcecff, 0x8a7a62, 1.35);
    s.add(this.hemisphere);
    this.sun = new THREE.DirectionalLight(0xfff1dc, 2.1);
    this.sun.position.set(9, 22, 4);
    this.sun.target.position.set(0, 0, -14);
    this.sun.castShadow = true;
    const sh = this.sun.shadow;
    sh.mapSize.set(quality.shadowSize, quality.shadowSize);
    Object.assign(sh.camera, { left: -16, right: 16, top: 30, bottom: -30, near: 2, far: 70 });
    sh.bias = -0.0008;
    sh.normalBias = 0.03;
    s.add(this.sun, this.sun.target);

    this.buildGround();
    // poles along the track, every 16 m
    const post = new THREE.BoxGeometry(0.18, 6.9, 0.18).translate(0, 3.45, 0);
    const arm = new THREE.BoxGeometry(1.9, 0.12, 0.12).translate(-0.85, 6.6, 0);
    const lamp = new THREE.BoxGeometry(0.5, 0.14, 0.3).translate(-1.7, 6.48, 0);
    const poleGeo = mergeGeometries([post, arm, lamp])!;
    const poleMesh = new THREE.Mesh(poleGeo, new THREE.MeshLambertMaterial({ color: 0x59606b }));
    this.poles = new Instanced(poleMesh, 40, s, { cast: true, name: 'pole' });

    // obstacles from core.glb
    const node = (n: string) => {
      const o = core.scene.getObjectByName(n);
      if (!o) throw new Error('missing model ' + n);
      return o;
    };
    // Layered carriage panels can self-shadow through thin body walls on mobile GPUs.
    // Keep the train's shadow on the track while avoiding acne on its own shell.
    this.pools.train = new Instanced(node('train'), 60, s, { cast: true, receive: false, colors: true });
    this.pools.low = new Instanced(node('low'), 24, s, { cast: true, receive: true });
    this.pools.hurdle = new Instanced(node('hurdle'), 24, s, { cast: true, receive: true });
    this.pools.overhead = new Instanced(node('overhead'), 24, s, { cast: true, receive: true });
    this.pools.ramp = new Instanced(rampMesh(), 16, s, { cast: true, receive: true });
    const coin = node('coin');
    coin.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) (m.material as THREE.MeshLambertMaterial).emissive = new THREE.Color(0x6b4300);
    });
    this.coins = new Instanced(coin, 320, s, { cast: false });
    const glowMat = new THREE.MeshBasicMaterial({ map: glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), glowMat);
    glow.name = 'glow';
    this.halos = new Instanced(glow, 340, s, { colors: true });
    for (const p of this.halos.parts) p.mesh.renderOrder = 4;
    const card = (k: PowerKind) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: powerTexture(k), transparent: true, alphaTest: 0.1 }));
      m.name = 'power-' + k;
      return new Instanced(m, 4, s);
    };
    this.powerCards = { magnet: card('magnet'), shoes: card('shoes'), double: card('double') };

    this.player = new PlayerView(core, s);
    this.fx = new Fx(s);
  }

  private buildGround() {
    const s = this.scene;
    // The title camera looks back toward positive z, so the floor needs to reach
    // both sides of the runner instead of ending just behind the gameplay view.
    const z = 0;
    const track = trackTexture();
    track.repeat.set(3, GROUND_LEN / LANE_W);
    const trackMesh = new THREE.Mesh(new THREE.PlaneGeometry(LANE_W * 3, GROUND_LEN), new THREE.MeshLambertMaterial({ map: track }));
    trackMesh.rotation.x = -Math.PI / 2;
    trackMesh.position.set(0, 0, z);
    trackMesh.receiveShadow = true;
    s.add(trackMesh);
    // Three parallel tracks, built from raised timber sleepers and continuous steel rail profiles.
    const tieGroup = new THREE.Group();
    tieGroup.name = 'track sleepers and fasteners';
    const rows = Math.floor(GROUND_LEN / SLEEPER_SPACING) + 1;
    const tieCount = rows * 3;
    const sleeper = new THREE.InstancedMesh(
      new THREE.BoxGeometry(2.22, 0.14, 0.28),
      new THREE.MeshStandardMaterial({ map: sleeperTexture(), roughness: 0.94 }),
      tieCount,
    );
    sleeper.name = 'timber sleepers';
    sleeper.castShadow = true;
    sleeper.receiveShadow = true;
    const tieMat = new THREE.Matrix4();
    const tieColor = new THREE.Color();
    let tieIndex = 0;
    for (let lane = 0; lane < 3; lane++) {
      for (let row = 0; row < rows; row++) {
        const zPos = -GROUND_LEN / 2 + row * SLEEPER_SPACING;
        // Sink the timber slightly into the ballast so the track remains level with the runner's floor.
        tieMat.makeTranslation(laneX(lane), -0.05, zPos);
        sleeper.setMatrixAt(tieIndex, tieMat);
        const shade = 0.78 + ((row * 17 + lane * 23) % 18) / 100;
        tieColor.setRGB(shade, shade * 0.94, shade * 0.86);
        sleeper.setColorAt(tieIndex, tieColor);
        tieIndex++;
      }
    }
    sleeper.instanceMatrix.needsUpdate = true;
    if (sleeper.instanceColor) sleeper.instanceColor.needsUpdate = true;
    tieGroup.add(sleeper);

    const clipCount = tieCount * 4;
    const clips = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.16, 0.035, 0.11),
      new THREE.MeshPhongMaterial({ color: 0x59636b, specular: 0xb9c2c9, shininess: 65 }),
      clipCount,
    );
    clips.name = 'rail fastening clips';
    clips.receiveShadow = true;
    let clipIndex = 0;
    for (let lane = 0; lane < 3; lane++) {
      const center = laneX(lane);
      for (let row = 0; row < rows; row++) {
        const zPos = -GROUND_LEN / 2 + row * SLEEPER_SPACING;
        for (const railSide of [-1, 1]) {
          const railX = center + railSide * RAIL_OFFSET;
          for (const clipSide of [-1, 1]) {
            tieMat.makeTranslation(railX + clipSide * 0.092, 0.035, zPos);
            clips.setMatrixAt(clipIndex++, tieMat);
          }
        }
      }
    }
    clips.instanceMatrix.needsUpdate = true;
    tieGroup.add(clips);
    s.add(tieGroup);
    this.trackTies = tieGroup;

    const railGeo = makeRailGeometry(GROUND_LEN + 18);
    const railMat = new THREE.MeshPhongMaterial({ color: 0x858d95, specular: 0xe1e7ed, shininess: 95 });
    for (let lane = 0; lane < 3; lane++) {
      for (const side of [-1, 1]) {
        const rail = new THREE.Mesh(railGeo, railMat);
        rail.name = `steel rail ${lane}-${side}`;
        rail.position.set(laneX(lane) + side * RAIL_OFFSET, 0.02, 0);
        rail.castShadow = true;
        rail.receiveShadow = true;
        s.add(rail);
      }
    }
    // gravel strip between the tracks and the sidewalk
    const edge = trackTexture();
    edge.repeat.set(0.3, GROUND_LEN / LANE_W);
    edge.offset.x = 0.35;
    for (const side of [-1, 1]) {
      const w = SIDEWALK_IN - LANE_W * 1.5;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, GROUND_LEN), new THREE.MeshLambertMaterial({ map: edge }));
      m.rotation.x = -Math.PI / 2;
      m.position.set(side * (LANE_W * 1.5 + w / 2), 0, z);
      m.receiveShadow = true;
      s.add(m);
    }
    const pave = pavingTexture();
    pave.repeat.set(2, GROUND_LEN / 1.75);
    const paveMat = new THREE.MeshLambertMaterial({ map: pave });
    const curbMat = new THREE.MeshLambertMaterial({ color: 0x9a9286 });
    for (const side of [-1, 1]) {
      const w = SIDEWALK_OUT - SIDEWALK_IN;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, GROUND_LEN), paveMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(side * (SIDEWALK_IN + w / 2), 0.25, z);
      m.receiveShadow = true;
      s.add(m);
      const curb = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.25, GROUND_LEN), curbMat);
      curb.position.set(side * (SIDEWALK_IN - 0.1), 0.125, z);
      curb.receiveShadow = true;
      s.add(curb);
    }
    const grass = groundTexture();
    grass.repeat.set(20, GROUND_LEN / 6);
    const g = new THREE.Mesh(new THREE.PlaneGeometry(120, GROUND_LEN), new THREE.MeshLambertMaterial({ map: grass }));
    g.rotation.x = -Math.PI / 2;
    g.position.set(0, -0.02, z);
    g.receiveShadow = true;
    s.add(g);
    // overhead wires: uniform along the track, so they never need to move
    const wireMat = new THREE.MeshBasicMaterial({ color: 0x2b2f36 });
    for (let l = 0; l < 3; l++) {
      const w = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, GROUND_LEN), wireMat);
      w.position.set(laneX(l), 6.45, z);
      s.add(w);
    }
    this.scrollTex = [track, edge, pave, grass];
  }

  /** Houses arrive later (scenery.glb loads in the background). */
  addScenery(gltf: GLTF) {
    const assets: { name: string; kind: 'building' | 'lot' }[] = [
      ...Array.from({ length: 13 }, (_, i) => ({ name: 'house' + (i + 1), kind: 'building' as const })),
      { name: 'vacant_lot', kind: 'lot' },
      { name: 'garden_lot', kind: 'lot' },
      ...['workshop', 'freight_shed', 'signal_hut', 'water_tower', 'platform'].map((name) => ({ name: 'depot_' + name, kind: 'building' as const })),
    ];
    for (const { name, kind } of assets) {
      const o = gltf.scene.getObjectByName(name);
      if (!o) continue;
      const box = new THREE.Box3().setFromObject(o);
      const size = box.getSize(new THREE.Vector3());
      // same settings as the barrier pools, so no new shader is needed
      this.houses.push(new Instanced(o, 32, this.scene, { cast: true, receive: true, name }));
      this.houseSize.push({ len: size.x, depth: size.z });
      this.houseKind.push(kind);
      this.houseArea.push(name.startsWith('depot_') ? 'depot' : 'city');
    }
  }
  /** Houses use the same shader as the barriers, so only their textures need uploading; no full warm-up
   *  (that would disturb a run already in progress). */
  warmScenery(renderer: THREE.WebGLRenderer) {
    for (const h of this.houses) for (const p of h.parts) {
      const m = p.mesh.material as THREE.MeshLambertMaterial;
      if (m.map) renderer.initTexture(m.map);
    }
  }
  get hasScenery() {
    return this.houses.length > 0;
  }

  resize(w: number, h: number) {
    this.aspect = w / h;
    this.camera.aspect = this.aspect;
    this.camera.updateProjectionMatrix();
  }

  event(ev: SimEvent) {
    const fx = this.fx;
    switch (ev.type) {
      case 'coin':
        fx.burst(ev.x, ev.y, 0, 5, 0xffd75a, { speed: 2.4, up: 1.5, size: 0.4, life: 0.35, grav: 3 });
        break;
      case 'power':
        fx.burst(ev.x, ev.y, 0, 26, POWER_COLORS[ev.kind], { speed: 5, up: 2, size: 0.55, life: 0.6, grav: 2 });
        this.flash = 0.25;
        break;
      case 'land':
        if (ev.fall > 0.6) fx.burst(this.player.root.position.x, this.player.root.position.y + 0.1, 0.2, 6, 0x9a8f80, { speed: 2, up: 0.6, size: 0.5, life: 0.4, grav: 1 });
        break;
      case 'stumble':
        this.shake = 0.35;
        fx.burst(ev.x, ev.y + 1, -0.3, 10, 0xffffff, { speed: 3.5, up: 1, size: 0.35, life: 0.35 });
        break;
      case 'bump':
        this.shake = 0.15;
        break;
      case 'crash':
        this.shake = 0.8;
        fx.burst(ev.x, ev.y + 1, -0.6, 28, 0xffb347, { speed: 6, up: 2, size: 0.6, life: 0.6, grav: 5 });
        break;
    }
  }

  sync(sim: Sim, dt: number, menu: boolean) {
    this.time += dt;
    const pd = sim.d;
    const zOf = (d: number) => -(d - pd);
    this.updateAreaTheme(menu ? 0 : pd);
    this.trackTies.position.z = pd % SLEEPER_SPACING;
    // scrolling ground
    for (const t of this.scrollTex) t.offset.y = (pd / (GROUND_LEN / t.repeat.y)) % 1;
    // obstacles
    for (const k in this.pools) this.pools[k].begin();
    const movers: Ob[] = [];
    for (const o of sim.obs) {
      if (o.d0 > pd + VIEW_AHEAD || o.d1 < pd - 12) continue;
      const x = laneX(o.lane);
      if (o.kind === 'train' || o.kind === 'mtrain') {
        for (let c = 0; c < o.cars; c++) {
          const dc = o.d0 + c * (CAR_LEN + CAR_GAP) + CAR_LEN / 2;
          m4.makeScale(1, 1, TRAIN_LENGTH_SCALE).setPosition(x, 0, zOf(dc));
          this.pools.train.add(m4, TRAIN_TINTS[o.variant % 3]);
        }
        if (o.kind === 'mtrain') movers.push(o);
      } else {
        m4.makeTranslation(x, 0, zOf((o.d0 + o.d1) / 2));
        this.pools[o.kind].add(m4);
      }
    }
    for (const k in this.pools) this.pools[k].end();
    // coins + glow
    this.coins.begin();
    this.halos.begin();
    q.setFromEuler(e.set(0, this.time * 3.2, 0));
    const camQ = this.camera.quaternion;
    const gold = new THREE.Color(1.0, 0.75, 0.25).multiplyScalar(0.55);
    for (const c of sim.coinList) {
      if (c.d > pd + VIEW_AHEAD - 20) continue;
      const z = zOf(c.d);
      m4.compose(v.set(c.x, c.y, z), q, one);
      this.coins.add(m4);
      m4.compose(v.set(c.x, c.y, z + 0.05), camQ, sc.set(1.5, 1.5, 1.5));
      this.halos.add(m4, gold);
    }
    // power-up cards
    for (const k in this.powerCards) this.powerCards[k as PowerKind].begin();
    for (const p of sim.powers) {
      if (p.d > pd + VIEW_AHEAD - 20) continue;
      const z = zOf(p.d);
      const bob = Math.sin(this.time * 3 + p.d) * 0.12;
      m4.compose(v.set(laneX(p.lane), p.y + bob, z), camQ, sc.set(1.1, 1.1, 1.1));
      this.powerCards[p.kind].add(m4);
      m4.compose(v.set(laneX(p.lane), p.y + bob, z + 0.05), camQ, sc.set(2.6, 2.6, 2.6));
      this.halos.add(m4, POWER_COLORS[p.kind]);
    }
    for (const k in this.powerCards) this.powerCards[k as PowerKind].end();
    // moving trains: headlights that blink, and a band of light thrown on the track ahead of them
    // (parked trains have none, so the ones that will move can be told apart from far away)
    for (const o of movers) {
      const x = laneX(o.lane);
      const z = zOf(o.d0) + 0.08;
      const blink = 0.75 + 0.25 * Math.sin(this.time * 14 + o.id);
      const far = Math.max(0, o.d0 - pd);
      const size = 1.6 + far * 0.035; // stays readable from far away (glows are not fogged)
      for (const side of [-1, 1]) {
        const on = side < 0 ? blink : 1.75 - blink;
        m4.compose(v.set(x + side * 0.72, 0.95, z), camQ, sc.set(size, size, size));
        this.halos.add(m4, LIGHT.clone().multiplyScalar(on));
      }
      m4.compose(v.set(x, 2.9, z), camQ, sc.set(1.1, 1.1, 1.1));
      this.halos.add(m4, LIGHT_RED.clone().multiplyScalar(blink));
      const len = 18;
      m4.compose(v.set(x, 0.06, z + len / 2), FLAT, sc.set(2.2, len, 1));
      this.halos.add(m4, LIGHT.clone().multiplyScalar(0.35 + 0.15 * blink));
    }
    this.coins.end();
    this.halos.end();
    // poles
    this.poles.begin();
    const first = Math.floor((pd - 10) / 16) * 16;
    for (let d = first; d < pd + VIEW_AHEAD; d += 16) {
      m4.makeTranslation(SIDEWALK_IN + 0.3, 0.25, zOf(d));
      this.poles.add(m4);
      m4.makeRotationY(Math.PI).setPosition(-SIDEWALK_IN - 0.3, 0.25, zOf(d + 8));
      this.poles.add(m4);
    }
    this.poles.end();
    this.syncHouses(pd, zOf, menu);
    // runner, camera, effects
    if (menu) this.player.menu(dt);
    this.updateCamera(sim, dt, menu);
    const speedFactor = menu || !sim.alive ? 0 : Math.max(0, Math.min(1, (sim.speed - 14) / 12));
    this.fx.update(dt, this.camera, menu || !sim.alive ? 0 : sim.speed, speedFactor);
    // power trails
    if (!menu && sim.alive) {
      const px = sim.x, py = sim.y;
      if (sim.power.shoes > 0 && Math.random() < dt * 30) this.fx.burst(px + (Math.random() - 0.5) * 0.4, py + 0.1, 0.3, 1, 0x3ee08a, { speed: 0.6, up: 0.4, size: 0.3, life: 0.4, grav: 0 });
      if (sim.power.magnet > 0 && Math.random() < dt * 20) this.fx.burst(px, py + 1.2, 0, 1, 0xff5a64, { speed: 1.5, up: 0, size: 0.25, life: 0.3, grav: 0, world: false });
      if (sim.power.double > 0 && Math.random() < dt * 12) this.fx.burst(px, py + 2.0, 0, 1, 0xffc23d, { speed: 0.8, up: 0.8, size: 0.25, life: 0.5, grav: 0, world: false });
    }
  }

  private syncHouses(pd: number, zOf: (d: number) => number, menu: boolean) {
    if (!this.houses.length) return;
    // drop houses behind, add houses ahead
    this.placed = this.placed.filter((h) => h.d + h.len / 2 > pd - 60);
    for (const side of [0, 1]) {
      if (this.nextHouse[side] < pd - 60) this.nextHouse[side] = pd - 60;
      let guard = 0;
      while (this.nextHouse[side] < pd + VIEW_AHEAD && guard++ < 30) {
        const used = new Array(this.houses.length).fill(0);
        for (const h of this.placed) used[h.type]++;
        const area = menu ? 'city' : areaAt(this.nextHouse[side]);
        const houseArea = area === 'depot' ? 'depot' : 'city';
        const available = this.houses.map((_, i) => i)
          .filter((i) => this.houseArea[i] === houseArea && used[i] < this.houses[i].capacity);
        if (!available.length) break;
        const previous = this.placed
          .filter((h) => h.side === side)
          .reduce<House | undefined>((last, h) => !last || h.d > last.d ? h : last, undefined);
        const buildings = available.filter((i) => this.houseKind[i] === 'building');
        const lots = available.filter((i) => this.houseKind[i] === 'lot');
        const chooseLot = lots.length > 0 && this.houseKind[previous?.type ?? -1] !== 'lot' && this.rng.chance(0.18);
        let choices = chooseLot && lots.length ? lots : buildings;
        if (!choices.length) choices = available;
        const varied = choices.filter((i) => i !== previous?.type);
        const type = this.rng.pick(varied.length ? varied : choices);
        const { len, depth } = this.houseSize[type];
        this.placed.push({ type, side, d: this.nextHouse[side] + len / 2, len, depth });
        this.nextHouse[side] += len + this.rng.range(1, 5);
      }
    }
    for (const h of this.houses) h.begin();
    for (const h of this.placed) {
      const sgn = h.side === 0 ? 1 : -1;
      m4.makeRotationY(sgn > 0 ? -Math.PI / 2 : Math.PI / 2).setPosition(sgn * (SIDEWALK_OUT + 0.6 + h.depth / 2), 0, zOf(h.d));
      this.houses[h.type].add(m4);
    }
    // A distant row gives the title view a real town horizon behind the nearby houses.
    // It is only drawn on the home screen, where the camera faces the opposite direction.
    if (menu && this.houses.length >= 3) {
      const backdropZ = zOf(-175);
      const buildings = this.houseKind.map((kind, i) => kind === 'building' && this.houseArea[i] === 'city' ? i : -1).filter((i) => i >= 0);
      const lots = this.houseKind.map((kind, i) => kind === 'lot' && this.houseArea[i] === 'city' ? i : -1).filter((i) => i >= 0);
      let x = -96;
      let segment = 0;
      while (x < 96) {
        const isLot = lots.length > 0 && segment % 8 === 4;
        const type = isLot
          ? lots[Math.floor(segment / 8) % lots.length]
          : buildings[(segment + Math.floor(segment / 8) * 3) % buildings.length];
        const len = this.houseSize[type].len;
        // Face the far row toward the title camera; runtime side rows face toward the tracks.
        m4.makeRotationY(Math.PI).setPosition(x + len / 2, 0, backdropZ);
        this.houses[type].add(m4);
        x += len + (isLot ? 2.2 : 0.8);
        segment++;
      }
    }
    for (const h of this.houses) h.end();
  }

  private updateAreaTheme(distance: number) {
    const { from, to, mix } = areaTransitionAt(distance);
    const a = AREA_PALETTES[from], b = AREA_PALETTES[to];
    updateSkyTexture(this.sky, cssColor(a.skyTop, b.skyTop, mix), cssColor(a.skyMiddle, b.skyMiddle, mix), cssColor(a.skyHorizon, b.skyHorizon, mix));
    this.fog.color.set(cssColor(a.fog, b.fog, mix));
    this.fog.near = THREE.MathUtils.lerp(a.fogNear, b.fogNear, mix);
    this.fog.far = THREE.MathUtils.lerp(a.fogFar, b.fogFar, mix);
    this.hemisphere.color.set(cssColor(a.hemiSky, b.hemiSky, mix));
    this.hemisphere.groundColor.set(cssColor(a.hemiGround, b.hemiGround, mix));
    this.hemisphere.intensity = THREE.MathUtils.lerp(a.hemiIntensity, b.hemiIntensity, mix);
    this.sun.color.set(cssColor(a.sun, b.sun, mix));
    this.sun.intensity = THREE.MathUtils.lerp(a.sunIntensity, b.sunIntensity, mix);
  }

  resetScenery() {
    this.placed = [];
    this.nextHouse = [-60, -60];
    this.player.reset();
  }

  private updateCamera(sim: Sim, dt: number, menu: boolean) {
    const cam = this.camera;
    const portrait = Math.max(0, Math.min(1, (1.2 - this.aspect) / 0.72));
    if (menu) {
      // in front of the runner, looking back at it; the runner sits above the panel (portrait)
      // or to the left of it (landscape)
      const t = this.time * 0.15;
      const wide = this.aspect > 1.25;
      cam.position.set(Math.sin(t) * 0.8 + (wide ? -1.2 : 0), 1.7 + portrait * 0.5, -4.6 - portrait * 1.6);
      cam.fov = 50 + portrait * 16;
      cam.updateProjectionMatrix();
      cam.lookAt(wide ? -2.2 : 0, wide ? 0.95 : 0.25 - portrait * 0.35, 0);
      this.camY = 0;
      return;
    }
    const target = sim.grounded ? sim.y : Math.max(sim.groundY, Math.min(sim.y, this.camY + 1.0));
    this.camY += (target - this.camY) * Math.min(1, dt * 5);
    const dist = 5.4 + portrait * 2.4;
    const height = 2.75 + portrait * 1.5;
    const sx = sim.x * 0.72;
    let ox = 0, oy = 0;
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt);
      const a = this.shake * 0.5;
      ox = (Math.random() - 0.5) * a;
      oy = (Math.random() - 0.5) * a;
    }
    cam.position.set(sx + ox, this.camY + height + oy, dist);
    const speedFactor = Math.max(0, Math.min(1, (sim.speed - 12) / 15));
    const fov = 58 + portrait * 17 + speedFactor * 10;
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov += (fov - cam.fov) * Math.min(1, dt * 3);
      cam.updateProjectionMatrix();
    }
    cam.lookAt(sim.x * 0.85, this.camY + 1.25, -8);
  }

  takeFlash() {
    const f = this.flash;
    this.flash = 0;
    return f;
  }

  /** Put one of every instanced thing in view, so every shader (and shadow shader) compiles now, not mid-run. */
  warm(renderer: THREE.WebGLRenderer) {
    const all = [...Object.values(this.pools), this.coins, this.halos, this.poles, ...Object.values(this.powerCards), ...this.houses];
    for (const p of all) {
      p.begin();
      m4.makeTranslation(0, 1, -6);
      p.add(m4, new THREE.Color(1, 1, 1));
      p.end();
    }
    this.fx.warm(this.camera);
    for (const a of Object.values(this.player.actions)) a.play();
    renderer.compile(this.scene, this.camera);
    renderer.render(this.scene, this.camera);
    for (const a of Object.values(this.player.actions)) a.stop();
    this.player.current = null;
    for (const p of all) { p.begin(); p.end(); }
    this.fx.clear();
  }
}
