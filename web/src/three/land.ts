// The shape of the island: the model's real mistake hill, cut out of the ground, with rock underneath.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { learn, LESSONS, mistakeScore } from '../model';

export const SPREAD = 0.45, TALL = 2.7, MIDDLE = 4, BOTTOM = [1.4, 1.45] as const;
const LOW = -9, HIGH = 19, CELLS = 84, CENTER = 0.3;
// A logarithm, so the shallow valley and the steep walls both fit in the picture.
export const height = (a: number, b: number) => Math.max(0, Math.log(mistakeScore([a, b, 0]) / 0.27) / Math.log(3.8 / 0.27)) * TALL;
export const spot = (a: number, b: number, y: number) => new THREE.Vector3((a - MIDDLE) * SPREAD, y, (b - MIDDLE) * SPREAD);

export function dice(seed: number) { return () => (seed = seed * 16807 % 2147483647) / 2147483647; }
function wobble(x: number, z: number) { // cheap smooth noise, about -1 to 1
  return Math.sin(x * 1.7 + Math.sin(z * 2.3) * 1.3) * 0.5 + Math.sin(z * 3.1 + Math.sin(x * 2.9) * 1.1) * 0.3 + Math.sin(x * 6.3 + z * 5.1 + Math.sin(z * 7.7)) * 0.2;
}

export interface Land { top: THREE.BufferGeometry; rock: THREE.BufferGeometry; surface: (x: number, z: number) => number; free: (x: number, z: number) => number; rim: (angle: number) => number }
let shared: Land | null = null;

export function land(): Land {
  if (shared) return shared;
  // Work the score out on a coarse grid and join the points with smooth curves: exact enough, and 10 times faster.
  const grid = new Float32Array((CELLS + 1) ** 2), step = (HIGH - LOW) / CELLS;
  for (let j = 0; j <= CELLS; j++) for (let i = 0; i <= CELLS; i++) grid[j * (CELLS + 1) + i] = height(LOW + i * step, LOW + j * step);
  const curve = (a: number, b: number, c: number, d: number, t: number) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
  const smooth = (x: number, z: number) => {
    const u = Math.max(1, Math.min(CELLS - 2.001, (x / SPREAD + MIDDLE - LOW) / step)), v = Math.max(1, Math.min(CELLS - 2.001, (z / SPREAD + MIDDLE - LOW) / step));
    const i = Math.floor(u), j = Math.floor(v), row = (r: number) => { const k = r * (CELLS + 1) + i; return curve(grid[k - 1], grid[k], grid[k + 1], grid[k + 2], u - i); };
    return Math.max(0, curve(row(j - 1), row(j), row(j + 1), row(j + 2), v - j));
  };
  // Where balls land must stay clear and match the maths, so bumps and trees keep away from it.
  const kept: [number, number][] = [];
  for (const l of LESSONS) for (const w of learn(l).path) {
    const x = (w[0] - MIDDLE) * SPREAD, z = (w[1] - MIDDLE) * SPREAD;
    if (!kept.some(k => Math.hypot(k[0] - x, k[1] - z) < 0.12)) kept.push([x, z]);
  }
  const free = (x: number, z: number) => Math.min(...kept.map(k => Math.hypot(k[0] - x, k[1] - z)));
  const surface = (x: number, z: number) => {
    const rough = Math.min(1, Math.max(0, free(x, z) - 0.35) / 1.2);
    return smooth(x, z) + rough * (wobble(x * 1.3, z * 1.3) * 0.13 + wobble(x * 4.1, z * 4.1) * 0.035);
  };
  const rim = (angle: number) => 4.75 + 0.5 * Math.cos(2 * (angle - Math.PI / 4)) + wobble(Math.cos(angle) * 2.4, Math.sin(angle) * 2.4) * 0.3 + Math.sin(angle * 23) * 0.03;

  const AROUND = 300, OUT = 150, places: number[] = [], heights: number[] = [], index: number[] = [];
  for (let j = 0; j <= OUT; j++) for (let i = 0; i <= AROUND; i++) {
    const angle = i / AROUND * Math.PI * 2, r = rim(angle) * (j / OUT) ** 0.85, x = CENTER + Math.cos(angle) * r, z = CENTER + Math.sin(angle) * r;
    places.push(x, surface(x, z), z); heights.push(smooth(x, z) / TALL);
    if (j < OUT && i < AROUND) { const a = j * (AROUND + 1) + i, b = a + AROUND + 1; index.push(a, a + 1, b, b, a + 1, b + 1); }
  }
  const top = new THREE.BufferGeometry().setIndex(index);
  top.setAttribute('position', new THREE.Float32BufferAttribute(places, 3)).setAttribute('trueHeight', new THREE.Float32BufferAttribute(heights, 1));
  top.computeVertexNormals();
  const seam = (n: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, rows: number) => { // the first and last column are the same place, so they must share a normal
  for (let j = 0; j <= rows; j++) { const a = j * (AROUND + 1), b = a + AROUND; const x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.hypot(x, y, z) || 1; n.setXYZ(a, x / l, y / l, z / l); n.setXYZ(b, x / l, y / l, z / l); }
  };
  seam(top.attributes.normal, OUT);

  const DOWN = 34, side: number[] = [], sideIndex: number[] = [];
  for (let j = 0; j <= DOWN; j++) for (let i = 0; i <= AROUND; i++) {
    const angle = i / AROUND * Math.PI * 2, t = j / DOWN, c = Math.cos(angle), s = Math.sin(angle);
    const x0 = CENTER + c * rim(angle), z0 = CENTER + s * rim(angle), y0 = surface(x0, z0);
    const deep = -2.7 - wobble(c * 3, s * 3) * 0.6 * (1 - t ** 3) - t * t * 1.2, y = y0 + (deep - y0) * t;
    const ledge = Math.abs(Math.sin(y * 4.2 + wobble(c * 5, s * 5) * 1.4)) * 0.13, bulge = wobble(c * 5 + y * 1.1, s * 5 - y * 0.9) * 0.2;
    const r = rim(angle) * (1 - 0.84 * t ** 2.1 - 0.16 * t ** 9) + (j ? (ledge + bulge) * Math.min(1, t * 9) * (1 - t) : 0);
    side.push(CENTER + c * r, y, CENTER + s * r);
    if (j < DOWN && i < AROUND) { const a = j * (AROUND + 1) + i, b = a + AROUND + 1; sideIndex.push(a, a + 1, b, b, a + 1, b + 1); }
  }
  const rock = new THREE.BufferGeometry().setIndex(sideIndex);
  rock.setAttribute('position', new THREE.Float32BufferAttribute(side, 3)).setAttribute('trueHeight', new THREE.Float32BufferAttribute(new Float32Array(side.length / 3).fill(-1), 1));
  rock.computeVertexNormals(); seam(rock.attributes.normal, DOWN);
  return (shared = { top, rock, surface, free, rim });
}

const tint = (g: THREE.BufferGeometry, color: (x: number, y: number, z: number) => THREE.Color) => {
  const p = g.attributes.position, c: number[] = [];
  for (let i = 0; i < p.count; i++) c.push(...color(p.getX(i), p.getY(i), p.getZ(i)).toArray());
  return g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
};

/** One conifer, 1 unit tall: a thin trunk and drooping branches. Slower computers get fewer, wider branches. */
export function pine(branches = 92, pieces = 5) {
  const random = dice(11), trunk = tint(new THREE.CylinderGeometry(0.006, 0.02, 0.98, 6).translate(0, 0.47, 0).toNonIndexed(), () => new THREE.Color('#2e241c'));
  trunk.deleteAttribute('uv');
  const p: number[] = [], c: number[] = [], n: number[] = [], inner = new THREE.Color('#0f1a13'), outer = new THREE.Color('#4c6248'), mixed = new THREE.Color();
  for (let k = 0; k < branches; k++) {
    const t = (k / (branches - 1)) ** 0.88, y = 0.13 + t * 0.84, long = (0.215 * (1 - t) ** 0.78 + 0.012) * (0.72 + random() * 0.5), turn = k * 2.39996 + random() * 0.5, fall = -0.34 + t * 0.75 + random() * 0.14;
    const dx = Math.cos(turn), dz = Math.sin(turn), wide = (long * 0.3 + 0.008) * (pieces < 5 ? 1.45 : 1);
    for (let j = 0; j < pieces; j++) for (const side of [1, -1]) { // each piece is one spray of needles
      const at = 0.14 + j / pieces * 0.8, reach = wide * (1.15 - at * 0.8), x = long * at, up = y + x * fall - x * x * 0.9;
      const tip = [x + long * 0.24, up + long * 0.24 * fall - reach * 0.34, side * reach], a0 = [x - long * 0.05, up, 0], b0 = [x + long * 0.17, up + long * 0.17 * fall, 0];
      for (const v of side > 0 ? [a0, b0, tip] : [b0, a0, tip]) {
        p.push(v[0] * dx - v[2] * dz, v[1], v[0] * dz + v[2] * dx); n.push(dx * 0.55 - dz * v[2] * 2, 0.8, dz * 0.55 + dx * v[2] * 2);
        mixed.copy(inner).lerp(outer, Math.min(1, at * 0.75 + (v === tip ? 0.3 : 0)) * (0.7 + random() * 0.3)); c.push(mixed.r, mixed.g, mixed.b);
      }
    }
  }
  const leaves = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3)).setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)).setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  return mergeGeometries([trunk, leaves])!;
}

export function boulder() {
  const g = new THREE.IcosahedronGeometry(1, 5), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.88 + wobble(x * 1.5 + 1, z * 1.5 + y * 1.4) * 0.16;
    p.setXYZ(i, Math.max(-0.8, Math.min(0.8, x * k)), Math.max(-0.5, Math.min(0.62, y * k * 0.85)), Math.max(-0.84, Math.min(0.74, z * k)));
  }
  g.deleteAttribute('uv'); g.deleteAttribute('normal');
  const whole = mergeVertices(g, 1e-4);
  whole.computeVertexNormals();
  return whole;
}
