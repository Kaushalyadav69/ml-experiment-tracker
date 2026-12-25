// Everything that happens after the scene is drawn: fog with moonbeams, glow, and glass that bends the picture.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { quality } from '../quality';
import { vertexUv } from './stone';

export const WAVES = 4, PANES = 6;
const fogShader = `
varying vec2 vUv;
uniform sampler2D depth, moonDepth, stone; uniform mat4 unproject, moonView; uniform vec3 eye, moon; uniform sampler3D cloud; uniform float time, thick, day, open; uniform int steps; uniform vec4 beam;
uniform vec3 balls[8]; uniform vec3 colors[8]; uniform vec3 lamp;
float mist(vec3 p, float detail) {
  vec3 wind = vec3(time * 0.011, -time * 0.003, time * 0.007);
  float n = texture(cloud, p * 0.075 + wind).r * 0.68 + (detail > 0.0 ? texture(cloud, p * 0.23 - wind * 1.6).r : 0.5) * 0.32, r = length(p.xz - 0.3);
  float sea = smoothstep(-1.0, -2.7, p.y) * smoothstep(-5.6, -4.2, p.y) * smoothstep(0.36, 0.72, n) * smoothstep(17.0, 9.0, r) * 1.1;                  // clouds under the island
  float bank = exp(-pow((p.y + 0.55) * 1.05, 2.0)) * smoothstep(3.9, 5.7, r) * smoothstep(11.0, 7.0, r) * smoothstep(0.47, 0.8, n) * 0.85;               // banks drifting past its edge
  float valley = exp(-max(p.y - 0.05, 0.0) * 1.9) * smoothstep(5.4, 2.4, r) * smoothstep(0.3, 0.8, n) * 0.2 * step(-0.3, p.y);                            // mist on the ground
  float air = 0.012 * smoothstep(8.0, 3.0, r);                                                                                                         // makes the moonbeams visible
  float shut = smoothstep(open * 1.3 - 0.3, open * 1.3 + 0.12, n) * (1.0 - open) * 1.5;                                                                    // the cloud everything comes out of
  return (sea + bank + valley + air) * thick + shut;
}
// the exact amount of light one lamp adds along a ray, so its halo needs no steps
float halo(vec3 from, vec3 dir, float far, vec3 at, float size) {
  vec3 q = from - at; float b = dot(dir, q), c = dot(q, q) + size, s = inversesqrt(max(c - b * b, 1e-4));
  return s * (atan((far + b) * s) - atan(b * s));
}
void main() {
  float d = texture2D(depth, vUv).r;
  vec4 w = unproject * vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); vec3 to = w.xyz / w.w - eye;
  float far = min(length(to), 30.0); vec3 dir = normalize(to);
  // all fog lies between two heights, so only that part of the ray is walked
  float a1 = (3.6 - eye.y) / dir.y, a2 = (-5.6 - eye.y) / dir.y, from = max(0.0, min(a1, a2)), end = min(min(far, max(a1, a2)), length(eye) + 13.0), stepSize = max(0.0, end - from) / float(steps);
  float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float clear = 1.0; vec3 light = vec3(0.0); float look = dot(dir, moon), toMoon = 0.35 + 1.5 * pow(max(0.0, look), 6.0);
  for (int i = 0; i < 26; i++) {
    if (i >= steps) break;
    vec3 p = eye + dir * (from + (float(i) + jitter) * stepSize);
    float m = mist(p, 1.0) * stepSize; if (m < 0.0003) continue;
    vec4 s = moonView * vec4(p, 1.0); vec3 q = s.xyz * 0.5 + 0.5;
    float lit = q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0 ? 1.0 : step(q.z - 0.004, texture2D(moonDepth, q.xy).r);
    lit *= exp(-mist(p + moon * 0.75, 0.0) * 1.7); // the side away from the light is darker
    vec3 glow = mix(vec3(0.003, 0.005, 0.008) + vec3(0.075, 0.096, 0.12) * lit * toMoon, vec3(0.4, 0.47, 0.54) + vec3(0.56, 0.5, 0.42) * lit * min(toMoon, 1.0), day);
    float a = 1.0 - exp(-m * 2.2);
    light += clear * a * glow; clear *= 1.0 - a; if (clear < 0.01) break;
  }
  for (int i = 0; i < 8; i++) if (balls[i].y > -20.0) light += colors[i] * halo(eye, dir, far, balls[i], 0.012) * 0.016 * (1.0 - day * 0.85);
  // the thin beam of light over the lowest point
  vec2 e2 = eye.xz - beam.xz, d2 = dir.xz; float near = clamp(-dot(e2, d2) / max(dot(d2, d2), 1e-4), 0.0, far), up = eye.y + dir.y * near - beam.y, off = length(e2 + d2 * near);
  light += vec3(1.0, 0.93, 0.8) * (exp(-off * off * 900.0) * 0.5 + exp(-off * off * 26.0) * 0.07) * smoothstep(0.0, 0.1, up) * exp(-max(up, 0.0) * 0.85) * beam.w * (1.0 - day * 0.55);
  light += vec3(1.0, 0.55, 0.22) * (1.0 - day) * halo(eye, dir, far, lamp, 0.02) * 0.022;
  gl_FragColor = vec4(light, clear);
}`;
const mixShader = `
varying vec2 vUv; uniform sampler2D scene, fog; uniform vec2 px;
void main() {
  vec4 f = texture2D(fog, vUv) * 0.28;
  f += (texture2D(fog, vUv + px * vec2(1.5, 0.5)) + texture2D(fog, vUv + px * vec2(-0.5, 1.5)) + texture2D(fog, vUv + px * vec2(-1.5, -0.5)) + texture2D(fog, vUv + px * vec2(0.5, -1.5))) * 0.18;
  gl_FragColor = vec4(min(texture2D(scene, vUv).rgb, 12.0) * f.a + f.rgb, 1.0);
}`;
const glassShader = `
varying vec2 vUv; uniform sampler2D scene, stone; uniform vec2 size; uniform float time, day; uniform vec3 pointer; // pointer: x, y, strength
uniform vec4 waves[${WAVES}]; // x, y, age, strength
uniform vec4 panes[${PANES}]; uniform float paned; // glass buttons, in pixels from the bottom left
vec3 film(vec3 x) { x *= 1.0; return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
float edge(vec2 p, vec4 r) { float corner = min(r.z, r.w); vec2 q = abs(p - r.xy) - r.zw + corner; return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - corner; }
void main() {
  vec2 ratio = vec2(size.x / size.y, 1.0), bend = vec2(0.0); float split = 0.0, shine = 0.0;
  for (int i = 0; i < ${WAVES}; i++) {
    vec4 w = waves[i]; if (w.w <= 0.0) continue;
    vec2 d = (vUv - w.xy) * ratio; d.y *= 1.5; float r = length(d), gap = r - w.z * 0.62, near = exp(-gap * gap * 900.0) * w.w * exp(-w.z * 2.6) * smoothstep(0.02, 0.1, r);
    bend -= d / max(r, 1e-3) / ratio * near * sin(clamp(gap * 60.0, -3.0, 3.0)) * 0.018; split += near * 0.5; shine += near * 0.03;
  }
  vec2 d = (vUv - pointer.xy) * ratio; float r = length(d), near = pointer.z * exp(-r * r * 38.0);
  bend += near * (d * -0.07 + vec2(sin(r * 60.0 - time * 6.0)) * d * 0.025) / ratio; split += near * 0.12;
  vec2 at = vUv * size; float frost = 0.0, rimLight = 0.0;
  for (int i = 0; i < ${PANES}; i++) {
    if (panes[i].z <= 0.0) continue;
    float e = edge(at, panes[i]); if (e > 1.0) { shine -= 0.0; continue; }
    float depth = clamp(-e / 20.0, 0.0, 1.0), curve = 1.0 - sqrt(1.0 - (1.0 - depth) * (1.0 - depth));
    vec2 out2 = normalize(vec2(edge(at + vec2(1, 0), panes[i]) - e, edge(at + vec2(0, 1), panes[i]) - e) + 1e-5);
    float inside = smoothstep(1.0, -1.0, e) * paned;
    bend += (-out2 * curve * 34.0 + (at - panes[i].xy) * -0.12) / size * inside; split += curve * inside * 0.9;
    frost = max(frost, inside); shine += inside * mix(0.05, 0.1, day) * smoothstep(0.1, 0.95, (at.y - panes[i].y) / panes[i].w) * smoothstep(0.0, 0.35, depth);
    rimLight += inside * (exp(-depth * 17.0) * (0.12 + 0.6 * pow(max(0.0, dot(out2, normalize(vec2(-0.5, 0.85)))), 3.0)) + exp(-depth * 17.0) * 0.25 * pow(max(0.0, dot(out2, normalize(vec2(0.6, -0.8)))), 4.0));
  }
  vec2 fromMiddle = vUv - 0.5; split += dot(fromMiddle, fromMiddle) * 0.32;
  vec2 uv = vUv + bend, shift = (fromMiddle * 0.006 + bend * 0.16) * min(split, 1.4);
  vec3 c = vec3(texture2D(scene, uv + shift).r, texture2D(scene, uv).g, texture2D(scene, uv - shift).b);
  if (frost > 0.0) {
    vec2 rough = (texture2D(stone, at * 0.004).rg - 0.5) * 7.0 / size; vec3 soft = c;
    for (int i = 0; i < 6; i++) { float a = float(i) * 1.047; soft += texture2D(scene, uv + rough + vec2(cos(a), sin(a)) * 4.5 / size).rgb; }
    c = mix(c, mix(soft / 7.0 * 0.78 + vec3(0.012, 0.014, 0.016), soft / 7.0 * 0.86 + 0.13, day), frost);
  }
  c = film(c + rimLight * mix(0.55, 0.5, day) + shine);
  c *= 1.0 - dot(fromMiddle, fromMiddle) * mix(0.6, 0.14, day);
  c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  gl_FragColor = vec4(c + (fract(sin(dot(gl_FragCoord.xy + fract(time) * 61.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.022, 1.0);
}`;

const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) =>
  new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: vertexUv, fragmentShader, uniforms, depthTest: false, depthWrite: false }));

export class Lens {
  readonly fog: Record<string, THREE.IUniform>;
  readonly glass: Record<string, THREE.IUniform>;
  private scene = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(2, 2) });
  private haze = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: false });
  private mixed = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: false });
  private bloom = new UnrealBloomPass(new THREE.Vector2(2, 2), 0.5, 0.7, 0.8);
  private quads: FullScreenQuad[];
  private mix: Record<string, THREE.IUniform>;

  constructor(private renderer: THREE.WebGLRenderer, private cloud: THREE.Data3DTexture, stone: THREE.Texture, moonDepth: THREE.Texture) {
    const many = <T>(n: number, make: () => T) => Array.from({ length: n }, make);
    this.fog = {
      depth: { value: this.scene.depthTexture }, moonDepth: { value: moonDepth }, stone: { value: stone }, unproject: { value: new THREE.Matrix4() }, moonView: { value: new THREE.Matrix4() },
      cloud: { value: cloud }, open: { value: 1 }, steps: { value: 26 }, day: { value: 0 }, beam: { value: new THREE.Vector4(0, 0, 0, 1) }, eye: { value: new THREE.Vector3() }, moon: { value: new THREE.Vector3() }, time: { value: 0 }, thick: { value: 1 }, lamp: { value: new THREE.Vector3() },
      balls: { value: many(8, () => new THREE.Vector3(0, -50, 0)) }, colors: { value: many(8, () => new THREE.Vector3()) },
    };
    this.mix = { scene: { value: this.scene.texture }, fog: { value: this.haze.texture }, px: { value: new THREE.Vector2() } };
    this.glass = {
      scene: { value: this.mixed.texture }, stone: { value: stone }, size: { value: new THREE.Vector2() }, time: this.fog.time, day: this.fog.day, pointer: { value: new THREE.Vector3() }, paned: { value: 1 },
      waves: { value: many(WAVES, () => new THREE.Vector4()) }, panes: { value: many(PANES, () => new THREE.Vector4()) },
    };
    this.quads = [pass(fogShader, this.fog), pass(mixShader, this.mix), pass(glassShader, this.glass)];
  }

  resize(w: number, h: number) {
    const { fog: part, smooth, steps, level } = quality();
    this.fog.steps.value = steps;
    if (this.scene.samples !== smooth) { this.scene.samples = smooth; this.scene.dispose(); }
    this.scene.setSize(w, h); this.mixed.setSize(w, h); this.haze.setSize(Math.ceil(w * part), Math.ceil(h * part));
    this.bloom.setSize(Math.ceil(w / (3 + level)), Math.ceil(h / (3 + level)));
    this.mix.px.value.set(1 / this.haze.width, 1 / this.haze.height);
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    const r = this.renderer;
    this.fog.eye.value.copy(camera.position);
    this.fog.unproject.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    r.setRenderTarget(this.scene); r.render(scene, camera);
    r.setRenderTarget(this.haze); this.quads[0].render(r);
    r.setRenderTarget(this.mixed); this.quads[1].render(r);
    this.bloom.render(r, this.mixed, this.mixed, 0, false);
    r.setRenderTarget(null); this.quads[2].render(r);
  }

  dispose() {
    for (const t of [this.scene, this.haze, this.mixed]) t.dispose();
    this.cloud.dispose(); this.scene.depthTexture?.dispose(); this.bloom.dispose();
    for (const q of this.quads) { (q.material as THREE.Material).dispose(); q.dispose(); }
  }
}
