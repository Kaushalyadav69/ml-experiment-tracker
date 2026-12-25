// A small block of cloud: 3D noise that repeats without a seam. The fog looks up its thickness here.
import * as THREE from 'three';
import { dice } from './land';

const SIZE = 64;
let block: Uint8Array<ArrayBuffer> | null = null;

function bake() {
  const sum = new Float32Array(SIZE ** 3), random = dice(4242);
  for (const [cells, strength] of [[4, 0.5], [8, 0.27], [16, 0.15], [32, 0.08]]) {
    const dots = Float32Array.from({ length: cells ** 3 }, random), low = new Uint8Array(SIZE), high = new Uint8Array(SIZE), part = new Float32Array(SIZE);
    for (let i = 0; i < SIZE; i++) { const u = i / SIZE * cells, f = u % 1; low[i] = Math.floor(u); high[i] = (low[i] + 1) % cells; part[i] = f * f * (3 - 2 * f); }
    for (let z = 0, k = 0; z < SIZE; z++) for (let y = 0; y < SIZE; y++) {
      const a = (low[z] * cells + low[y]) * cells, b = (low[z] * cells + high[y]) * cells, c = (high[z] * cells + low[y]) * cells, d = (high[z] * cells + high[y]) * cells, fy = part[y], fz = part[z];
      const at = (x: number) => (dots[a + x] * (1 - fy) + dots[b + x] * fy) * (1 - fz) + (dots[c + x] * (1 - fy) + dots[d + x] * fy) * fz;
      const row = Array.from({ length: cells }, (_, x) => at(x));
      for (let x = 0; x < SIZE; x++) sum[k++] += strength * (row[low[x]] * (1 - part[x]) + row[high[x]] * part[x]);
    }
  }
  return Uint8Array.from(sum, v => Math.max(0, Math.min(255, (v - 0.5) * 520 + 128)));
}

export function cloud() {
  const t = new THREE.Data3DTexture(block ??= bake(), SIZE, SIZE, SIZE);
  t.format = THREE.RedFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true;
  return t;
}
