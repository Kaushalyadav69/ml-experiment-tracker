// Textures are worked out on the graphics card when the page opens, so there are no image files to download.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

export const vertexUv = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const noise = `
vec2 rnd(vec2 p) { p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453); }
float smoothNoise(vec2 p, float size) { // repeats every "size", so the texture has no seams
  vec2 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  #define G(o) dot(rnd(mod(i + o, size)) * 2.0 - 1.0, f - o)
  return mix(mix(G(vec2(0, 0)), G(vec2(1, 0)), u.x), mix(G(vec2(0, 1)), G(vec2(1, 1)), u.x), u.y);
}
`;
const heightShader = `varying vec2 vUv; ${noise}
void main() { // sharp ridges pushed around by softer ones, like weathered rock
  float ridge = 0.0, soft = 0.0, a = 0.5, keep = 1.0;
  vec2 bend = vec2(smoothNoise(vUv * 4.0, 4.0), smoothNoise(vUv.yx * 4.0 + 2.0, 4.0)) * 0.05;
  for (int i = 0; i < 7; i++) {
    float s = 4.0 * pow(2.0, float(i)); vec2 p = (vUv + bend) * s; float n = smoothNoise(p, s), k = 1.0 - abs(n) * 2.1; k *= k;
    ridge += a * k * keep; keep = clamp(k * 1.5, 0.0, 1.0); soft += a * n; a *= 0.53;
  }
  gl_FragColor = vec4(0.06 + ridge * 0.72 + soft * 0.42, 0.0, 0.0, 1.0);
}`;
const normalShader = `varying vec2 vUv; uniform sampler2D map; uniform float px;
void main() {
  #define H(x, y) texture2D(map, vUv + vec2(x, y) * px).r
  float c = H(0, 0), around = (H(5, 0) + H(-5, 0) + H(0, 5) + H(0, -5) + H(12, 9) + H(-12, -9)) / 6.0;
  vec2 n = vec2(H(-1, 0) - H(1, 0), H(0, -1) - H(0, 1)) * 9.0;
  gl_FragColor = vec4(n / sqrt(1.0 + dot(n, n)) * 0.5 + 0.5, clamp(c, 0.0, 1.0), clamp(0.72 + (c - around) * 3.2, 0.0, 1.0));
}`;

/** Red and green: which way the surface leans. Blue: height. Alpha: how much light gets into the cracks. */
export function bakeStone(renderer: THREE.WebGLRenderer, size = 1024) {
  const options = { depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping } as const;
  const heights = new THREE.WebGLRenderTarget(size, size, { ...options, type: THREE.HalfFloatType });
  const stone = new THREE.WebGLRenderTarget(size, size, { ...options, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 8 });
  const quad = new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: vertexUv, fragmentShader: heightShader }));
  renderer.setRenderTarget(heights); quad.render(renderer);
  (quad.material as THREE.Material).dispose();
  quad.material = new THREE.ShaderMaterial({ vertexShader: vertexUv, fragmentShader: normalShader, uniforms: { map: { value: heights.texture }, px: { value: 1 / size } } });
  renderer.setRenderTarget(stone); quad.render(renderer);
  renderer.setRenderTarget(null);
  (quad.material as THREE.Material).dispose(); quad.dispose(); heights.dispose();
  return stone;
}

/** Soft boxes in a dark room: what shiny things reflect. */
export function studio(renderer: THREE.WebGLRenderer, night = false) {
  const room = new THREE.Scene(), box = new THREE.BoxGeometry(), made: THREE.Material[] = [];
  room.background = new THREE.Color(night ? '#0d1116' : '#4b4d50');
  const lamp = (color: string, power: number, at: [number, number, number], size: [number, number, number]) => {
    const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power) }); made.push(m);
    const b = new THREE.Mesh(box, m); b.position.set(...at); b.scale.set(...size); b.lookAt(0, 0, 0); room.add(b);
  };
  lamp('#f3f7ff', night ? 5 : 9, [-5, 6, 4], [5, 3, 0.1]);
  lamp('#ffd9b0', night ? 2 : 4, [6, 1, -2], [1, 6, 0.1]);
  lamp('#dfe9f5', night ? 2 : 5, [2, 7, -4], [6, 0.8, 0.1]);
  const maker = new THREE.PMREMGenerator(renderer), light = maker.fromScene(room, 0.03);
  maker.dispose(); box.dispose(); made.forEach(m => m.dispose());
  return light;
}
