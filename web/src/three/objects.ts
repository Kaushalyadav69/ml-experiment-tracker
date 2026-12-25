// Small 3D objects for the pages. One hidden WebGL picture draws them all, then each is copied to its own place.
import * as THREE from 'three';
import { onQuality, quality, STILL } from '../quality';
import { onTheme, theme } from '../theme';
import { dice, land } from './land';
import { orb } from './orb';
import { bakeStone, studio } from './stone';

export type Kind = 'orb' | 'core' | 'glass';
export interface Look { color?: string; count?: number; gold?: boolean }
interface Item { canvas: HTMLCanvasElement; ink: CanvasRenderingContext2D; scene: THREE.Scene; camera: THREE.PerspectiveCamera; move: (time: number, x: number, y: number) => void; seen: boolean; still: boolean; fresh: boolean; last: number; x: number; y: number }

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
let stage: { renderer: THREE.WebGLRenderer; light: THREE.Texture; stone: THREE.Texture } | null = null;
const items = new Set<Item>();
const mouse = { x: 0, y: 0 };
let frame = 0, drawn = 0;

function getStage() {
  if (stage) return stage;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setPixelRatio(1); quality(renderer.getContext());
  const stone = bakeStone(renderer, 512).texture;
  addEventListener('pointermove', e => { mouse.x = e.clientX; mouse.y = e.clientY; }, { passive: true });
  return (stage = { renderer, light: studio(renderer).texture, stone });
}

// The baked stone keeps its height in blue, so it can double as a roughness and bump picture.
const rough = (o: THREE.MeshPhysicalMaterialParameters, repeat = 1, bump = 1) => {
  const m = new THREE.MeshPhysicalMaterial(o), t = getStage().stone.clone();
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.setScalar(repeat);
  m.onBeforeCompile = s => {
    s.uniforms.stoneMap = { value: getStage().stone };
    s.vertexShader = s.vertexShader.replace('void main() {', 'varying vec3 vPlace; varying vec3 vFace; void main() { vPlace = position; vFace = normal;');
    s.fragmentShader = s.fragmentShader.replace('void main() {', `varying vec3 vPlace; varying vec3 vFace; uniform sampler2D stoneMap;
void main() { vec3 k = pow(abs(normalize(vFace)), vec3(4.0)); k /= k.x + k.y + k.z; vec3 at = vPlace * float(${repeat});
 vec4 px = texture2D(stoneMap, at.zy), py = texture2D(stoneMap, at.xz), pz = texture2D(stoneMap, at.xy); vec4 st = px * k.x + py * k.y + pz * k.z;
 vec3 push = (vec3(0.0, px.g - 0.5, px.r - 0.5) * k.x + vec3(py.r - 0.5, 0.0, py.g - 0.5) * k.y + vec3(pz.r - 0.5, pz.g - 0.5, 0.0) * k.z) * float(${bump});`)
      .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= mix(1.0, mix(0.3, 1.2, st.a * smoothstep(0.1, 0.6, st.b)), min(1.0, float(' + bump + ')));')
      .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + (viewMatrix * vec4(push, 0.0)).xyz);')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(roughness + (0.5 - st.b) * 0.5, 0.04, 1.0);');
  };
  m.customProgramCacheKey = () => `rough${repeat}/${bump}`;
  return m;
};
const mesh = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); return o; };
const time = { value: 1 }, day = { value: theme() === 'day' ? 1 : 0 };
onTheme(() => { day.value = theme() === 'day' ? 1 : 0; items.forEach(i => { i.fresh = true; }); });

const makers: Record<Kind, (look: Look, body: THREE.Group) => ((t: number, x: number, y: number) => void) | void> = {
  /** A ball of glowing smoke. */
  orb({ color = '#9aa4ab' }, body) {
    body.add(mesh(new THREE.SphereGeometry(1, 48, 32), orb(color, time, day, quality().orb))); body.scale.setScalar(1.3);
    return (_t, mx, my) => { body.rotation.set(my * 0.3, mx * 0.5, 0); };
  },
  /** A drilled sample of rock. One layer for each saved try; the best one is the bright layer on top. */
  core({ count = 4, gold = true }, body) {
    const n = Math.max(1, Math.min(8, count)), tall = Math.min(0.5, 2.05 / n), random = dice(n * 7 + 5);
    for (let i = 0; i < n; i++) {
      const top = gold && i === n - 1, g = new THREE.CylinderGeometry(0.82, 0.82, tall * 0.9, 110, 7, false), p = g.attributes.position, seed = random() * 40;
      for (let k = 0; k < p.count; k++) {
        const x = p.getX(k), y = p.getY(k), z = p.getZ(k), r = Math.hypot(x, z); if (r < 0.1) continue;
        const a = Math.atan2(z, x), lip = Math.abs(y) > tall * 0.4 ? 0.02 : 0, out = 1 + Math.sin(a * 5 + seed) * 0.008 + Math.sin(a * 13 + seed + y * 9) * 0.007 + Math.sin(a * 31 + y * 23) * 0.004 - lip;
        p.setXYZ(k, x * out, y + (Math.abs(y) > tall * 0.4 ? Math.sin(a * 4 + seed) * 0.008 * r : 0), z * out);
      }
      g.computeVertexNormals();
      const shade = [0.19, 0.3, 0.13, 0.24, 0.36, 0.16, 0.27][i % 7], tone = top ? new THREE.Color('#e9e4da') : new THREE.Color().setHSL(0.075 + random() * 0.03, 0.12, shade);
      body.add(mesh(g, rough({ color: tone, roughness: top ? 0.55 : 0.92 }, 0.62, 1.5), 0, (i - (n - 1) / 2) * tall));
    }
    if (gold) body.add(mesh(new THREE.CylinderGeometry(0.8, 0.8, 0.03, 90), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffb066').multiplyScalar(2.4) }), 0, (n - 1.5 - (n - 1) / 2) * tall));
    return (t, mx, my) => body.rotation.set(0.42 + my * 0.2, t * 0.16 + mx * 0.6, 0);
  },
  /** Solid glass over a piece of the island: it makes the small things big. */
  glass(_, body) {
    const g = land().top.clone(); g.computeBoundingSphere();
    const ground = mesh(g, rough({ color: '#77736a', roughness: 0.95 }, 0.9, 1.5)), under = mesh(land().rock.clone(), rough({ color: '#4a4640', roughness: 0.95 }, 0.5, 1.5));
    for (const m of [ground, under]) { m.scale.setScalar(0.2); m.position.y = -0.3; body.add(m); }
    const ball = mesh(new THREE.SphereGeometry(0.42, 96, 64), new THREE.MeshPhysicalMaterial({ roughness: 0, transmission: 1, thickness: 0.7, ior: 1.38, dispersion: 1.5, envMapIntensity: 0.75, specularIntensity: 1 }));
    body.add(ball);
    return (t, mx, my) => { body.rotation.set(1.0 + my * 0.12, 0.7 + mx * 0.35, 0); ball.position.set(Math.sin(t * 0.4) * 0.12 + mx * 0.12, 0.12 + Math.sin(t * 0.7) * 0.03, Math.cos(t * 0.4) * 0.1); };
  },
};

function start(item: Item) {
  items.add(item);
  if (!frame) frame = requestAnimationFrame(loop);
}
function loop(now: number) {
  const due = [...items].filter(i => i.seen && (i.fresh || !(i.still || quality().level === STILL)) && (i.fresh || now - i.last > (quality().level > 1 ? 62 : 30)));
  frame = items.size ? requestAnimationFrame(loop) : 0;
  if (!due.length || document.hidden || now - drawn < 15) return;
  drawn = now; time.value = calm() ? 3 : now / 1000 % 3600;
  const { renderer } = getStage(), w = Math.max(...due.map(i => i.canvas.width)), h = Math.max(...due.map(i => i.canvas.height));
  const size = renderer.getSize(new THREE.Vector2());
  if (size.x < w || size.y < h) renderer.setSize(Math.max(size.x, w), Math.max(size.y, h), false);
  const tall = renderer.domElement.height;
  for (const i of due) {
    if (!i.canvas.width) continue;
    const box = i.canvas.getBoundingClientRect(), aim = (v: number) => Math.max(-1, Math.min(1, v));
    if (mouse.x || mouse.y) { i.x += (aim((mouse.x - box.left - box.width / 2) / innerWidth * 2) - i.x) * 0.09; i.y += (aim((mouse.y - box.top - box.height / 2) / innerHeight * 2) - i.y) * 0.09; }
    const flow = (box.top + box.height / 2) / innerHeight - 0.5; // things turn a little as the page moves
    i.move(calm() ? 1 : now / 1000, calm() ? 0 : i.x + flow * 1.1, calm() ? 0 : i.y);
    renderer.setViewport(0, 0, i.canvas.width, i.canvas.height);
    renderer.setScissor(0, 0, i.canvas.width, i.canvas.height); renderer.setScissorTest(true);
    renderer.render(i.scene, i.camera);
    i.ink.clearRect(0, 0, i.canvas.width, i.canvas.height);
    i.ink.drawImage(renderer.domElement, 0, tall - i.canvas.height, i.canvas.width, i.canvas.height, 0, 0, i.canvas.width, i.canvas.height);
    i.fresh = false; i.last = now;
  }
}

export function show(canvas: HTMLCanvasElement, kind: Kind, look: Look = {}) {
  const { light } = getStage(), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(26, 1, 0.1, 30), body = new THREE.Group();
  scene.environment = light; scene.environmentIntensity = 0.55; scene.add(body); camera.position.z = 6.2;
  const key = new THREE.DirectionalLight('#fff0dc', 3.4); key.position.set(-4, 5, 3); scene.add(key);
  const back = new THREE.DirectionalLight('#a9c4e6', 2.2); back.position.set(5, 2, -4); scene.add(back);
  const item: Item = { canvas, ink: canvas.getContext('2d')!, scene, camera, move: makers[kind](look, body) ?? (() => {}), seen: false, still: calm(), fresh: true, x: 0, y: 0, last: 0 };
  const fit = () => {
    const ratio = Math.min(devicePixelRatio, quality().small);
    canvas.width = Math.round(canvas.clientWidth * ratio); canvas.height = Math.round(canvas.clientHeight * ratio);
    if (canvas.width) { camera.aspect = canvas.width / canvas.height; camera.updateProjectionMatrix(); item.fresh = true; }
  };
  const sizes = new ResizeObserver(fit); sizes.observe(canvas); fit(); const off = onQuality(fit);
  const see = new IntersectionObserver(([e]) => { item.seen = e.isIntersecting; item.fresh = true; }); see.observe(canvas);
  start(item);
  return () => {
    off(); items.delete(item); sizes.disconnect(); see.disconnect();
    scene.traverse(o => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); for (const m of [o.material].flat()) { m.map?.dispose(); m.dispose(); } } });
  };
}

