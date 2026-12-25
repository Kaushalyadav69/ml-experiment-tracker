// The model's real "mistake hill", as a floating island at night.
// Left-right and front-back are two numbers the model can change. Height is how wrong it is.
import * as THREE from 'three';
import type { Try, Weights } from '../model';
import { cloud } from './cloud';
import { boulder, BOTTOM, dice, height, land, pine, SPREAD, spot, TALL } from './land';
import { Lens, PANES, WAVES } from './lens';
import { orb } from './orb';
import { bakeStone, studio } from './stone';
import { lower, onQuality, quality, STILL } from '../quality';
import { onTheme, theme } from '../theme';

const MOON = new THREE.Vector3(-0.62, 0.62, -0.62).normalize();

const groundCode = {
  vertex: `attribute float trueHeight; varying float vHigh; varying vec3 vPlace; varying vec3 vLean;
void main() { vHigh = trueHeight; vPlace = position; vLean = normal;`,
  head: `varying float vHigh; varying vec3 vPlace; varying vec3 vLean;
uniform sampler2D stone; uniform float time, day; uniform vec3 balls[8]; uniform vec3 colors[8]; uniform vec4 rings[${WAVES}];
float line(float v, float w) { float d = abs(fract(v - 0.5) - 0.5) / fwidth(v); return 1.0 - smoothstep(w, w + 1.0, d); }
vec4 three(vec3 p, vec3 k) { return texture2D(stone, p.zy) * k.x + texture2D(stone, p.xz) * k.y + texture2D(stone, p.xy) * k.z; }
vec3 tilt(vec3 p, vec3 k, vec3 n, float amount) { // the texture's bumps, wrapped around all three directions
  vec2 x = (texture2D(stone, p.zy).rg - 0.5) * amount, y = (texture2D(stone, p.xz).rg - 0.5) * amount, z = (texture2D(stone, p.xy).rg - 0.5) * amount;
  return vec3(0.0, x.y, x.x) * k.x + vec3(y.x, 0.0, y.y) * k.y + vec3(z.x, z.y, 0.0) * k.z;
}
void main() {`,
  color: `
  vec3 lean = normalize(vLean), k = pow(abs(lean), vec3(5.0)); k /= k.x + k.y + k.z;
  vec4 big = three(vPlace * vec3(0.24, 0.34, 0.24), k), small = three(vPlace * 1.1 + 0.37, k), fine = three(vPlace * 4.3 + 0.11, k);
  float bump = big.b * 0.5 + small.b * 0.32 + fine.b * 0.18, dark = big.a * small.a * mix(1.0, fine.a, 0.6), side = step(vHigh, -0.5);
  float high = max(vHigh, 0.0), wild = small.b * 0.6 + big.b * 0.4 - 0.45;
  float flatness = smoothstep(0.7, 0.93, lean.y + wild * 0.45) * (1.0 - side);
  vec3 rockColor = mix(vec3(0.075, 0.074, 0.073), vec3(0.34, 0.33, 0.315), smoothstep(0.18, 0.8, bump));
  float layer = texture2D(stone, vec2(vPlace.y * 0.52 + big.b * 0.08, 0.3)).b;
  rockColor = mix(rockColor, mix(vec3(0.07, 0.06, 0.052), vec3(0.36, 0.31, 0.26), bump) * (0.45 + layer), side * 0.8);
  vec3 grass = mix(vec3(0.03, 0.036, 0.018), vec3(0.155, 0.16, 0.075), smoothstep(0.2, 0.85, fine.b * 0.6 + small.b * 0.4));
  grass = mix(grass, vec3(0.2, 0.165, 0.09) * (0.5 + fine.b), smoothstep(0.42, 0.72, big.b + wild * 0.5) * 0.65);
  vec3 land = mix(rockColor, grass, flatness * smoothstep(1.0, 0.45, high + wild * 0.9));
  land = mix(land, vec3(0.74, 0.77, 0.8), smoothstep(0.8, 1.12, high + wild * 0.9 + (lean.y - 0.8) * 0.9) * (1.0 - side) * 0.92);
  diffuseColor.rgb = land * mix(0.3, 1.0, dark);`,
  normal: `
  vec3 bent = normalize(lean + tilt(vPlace * vec3(0.24, 0.34, 0.24), k, lean, 1.3) + tilt(vPlace * 1.1 + 0.37, k, lean, 0.9 + side * 0.5) + tilt(vPlace * 4.3 + 0.11, k, lean, 0.7 + side * 0.4));
  normal = normalize((viewMatrix * vec4(bent, 0.0)).xyz);`,
  glow: `
  float lines = 0.0;
  if (side < 0.5) {
    lines = (line(high * 16.0, 0.0) * 0.22 + line(high * 4.0, 0.15) * 0.6) * smoothstep(1.5, 1.0, high);
    totalEmissiveRadiance += vec3(0.62, 0.7, 0.72) * lines * mix(0.2, 0.0, day);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95), lines * day * 0.55);
    for (int i = 0; i < ${WAVES}; i++) { // a ring of light where a ball lands
      if (rings[i].w <= 0.0) continue;
      float gap = length(vPlace - rings[i].xyz) - rings[i].w * 1.9;
      totalEmissiveRadiance += vec3(1.0, 0.9, 0.78) * exp(-gap * gap * 420.0) * exp(-rings[i].w * 2.6) * smoothstep(0.05, 0.3, rings[i].w) * 0.3;
    }
  }
  for (int i = 0; i < 8; i++) {
    vec3 d = balls[i] - vPlace; float r = dot(d, d); if (r > 4.0) continue;
    totalEmissiveRadiance += colors[i] * (diffuseColor.rgb + 0.02) * max(0.12, dot(bent, normalize(d))) * mix(0.8, 0.25, day) / (0.05 + r * 2.2);
  }`,
};

interface Trail { data: Try; at: number; ball: THREE.Mesh; streak: THREE.Mesh | null; pointAt: number[] }
export interface HillOptions { aside?: number; distance?: number; lift?: number; drift?: boolean; intro?: boolean; flow?: boolean; room?: number }
const soft = (a: number, b: number, t: number) => { const x = Math.max(0, Math.min(1, (t - a) / (b - a))); return x * x * x * (x * (x * 6 - 15) + 10); };

export class Hill {
  onLabels?: (places: Record<'start' | 'goal', [number, number]>) => void;
  onRound?: (round: number) => void;
  /** The opening is nearly over: time to show the words. */
  onArrive?: () => void;
  /** Buttons to turn into glass. The picture behind them bends. */
  panes: HTMLElement[] = [];
  private renderer: THREE.WebGLRenderer;
  private lens: Lens;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(32, 1, 0.5, 70);
  private live: Record<string, THREE.IUniform>;
  private sun!: THREE.DirectionalLight;
  private fill!: THREE.HemisphereLight;
  private lampLight!: THREE.PointLight;
  private stars!: THREE.Points;
  private day = theme() === 'day' ? 1 : 0;
  private arrived = false;
  private rush = 1;
  private flow = 0;
  private heaven: THREE.Object3D[] = [];
  private trails: Trail[] = [];
  private waves: { at: THREE.Vector3; age: number; power: number }[] = [];
  private watch: ResizeObserver;
  private see: IntersectionObserver;
  private toss: (() => void)[] = [];
  private frame = 0;
  private last = 0;
  private drawn = 0;
  private born = 0;
  private visible = true;
  private turn = 0;
  private wantTurn = 0;
  private lean = new THREE.Vector2();
  private wantLean = new THREE.Vector2();
  private poke = new THREE.Vector3(0.5, 0.5, 0);
  private playing: { trail: Trail; done: () => void } | null = null;
  private calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private low = matchMedia('(pointer: coarse)').matches || innerWidth < 700;
  private look!: ReturnType<typeof quality>;
  private trees?: { mesh: THREE.InstancedMesh; full: number };
  private slow = 0;
  private age = 0;
  private stopListening = new AbortController();

  constructor(private canvas: HTMLCanvasElement, private options: HillOptions = {}) {
    const renderer = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.look = quality(renderer.getContext());
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.autoUpdate = false; // nothing that casts a shadow moves, so the shadows are drawn once
    renderer.shadowMap.needsUpdate = true;
    const stone = bakeStone(renderer, this.low || this.look.level > 1 ? 512 : 1024), light = studio(renderer, true);
    this.toss.push(() => stone.dispose(), () => light.dispose());
    this.scene.environment = light.texture;
    this.scene.environmentIntensity = 0.16;

    const moon = this.sun = new THREE.DirectionalLight('#b9d2ec', 3.6), size = 6.6;
    moon.position.copy(MOON).multiplyScalar(14);
    moon.castShadow = true;
    moon.shadow.mapSize.setScalar(this.low ? 1024 : this.look.shadow);
    Object.assign(moon.shadow.camera, { left: -size, right: size, top: size, bottom: -size, near: 2, far: 28 });
    moon.shadow.bias = -0.0006; moon.shadow.normalBias = 0.03; moon.shadow.radius = 3;
    this.fill = new THREE.HemisphereLight('#7f98b4', '#0a0908', 0.3);
    this.scene.add(moon, this.fill);

    // the fog needs to know where the moon cannot reach
    const moonEye = new THREE.OrthographicCamera(-size, size, size, -size, 2, 28);
    moonEye.position.copy(moon.position); moonEye.lookAt(0, 0, 0); moonEye.updateMatrixWorld();
    const shade = new THREE.WebGLRenderTarget(1024, 1024, { depthTexture: new THREE.DepthTexture(1024, 1024, THREE.FloatType) });
    this.lens = new Lens(renderer, cloud(), stone.texture, shade.depthTexture!);
    this.lens.fog.moonView.value.multiplyMatrices(moonEye.projectionMatrix, moonEye.matrixWorldInverse);
    this.lens.fog.moon.value.copy(MOON);
    this.toss.push(() => { shade.depthTexture?.dispose(); shade.dispose(); }, () => this.lens.dispose());

    this.live = {
      stone: { value: stone.texture }, time: this.lens.fog.time, day: this.lens.fog.day, balls: this.lens.fog.balls, colors: this.lens.fog.colors,
      rings: { value: Array.from({ length: WAVES }, () => new THREE.Vector4()) },
    };
    this.build();
    const plain = new THREE.MeshDepthMaterial();
    this.scene.overrideMaterial = plain;
    renderer.setRenderTarget(shade); renderer.render(this.scene, moonEye); renderer.setRenderTarget(null);
    this.scene.overrideMaterial = null; plain.dispose();
    this.scene.add(...(this.heaven = this.sky()));

    const signal = this.stopListening.signal;
    let grab: [number, number] | null = null;
    if (!options.drift) {
      canvas.addEventListener('pointerdown', e => { grab = [e.clientX, this.wantTurn]; canvas.setPointerCapture(e.pointerId); }, { signal });
      canvas.addEventListener('pointermove', e => { if (grab) this.wantTurn = grab[1] + (e.clientX - grab[0]) / 260; }, { signal });
      for (const end of ['pointerup', 'pointercancel'] as const) canvas.addEventListener(end, () => { grab = null; }, { signal });
    }
    if (!this.calm && !this.low) addEventListener('pointermove', e => {
      if (!this.visible || this.look.level === STILL) return;
      const box = canvas.getBoundingClientRect(), x = (e.clientX - box.left) / box.width, y = 1 - (e.clientY - box.top) / box.height;
      this.poke.z = Math.min(1, this.poke.z + Math.hypot(e.movementX, e.movementY) / 260);
      this.poke.x += (x - this.poke.x) * 0.45; this.poke.y += (y - this.poke.y) * 0.45;
      this.wantLean.set((x - 0.5) * 0.3, (y - 0.5) * 0.14);
    }, { signal, passive: true });
    this.watch = new ResizeObserver(() => this.resize());
    this.watch.observe(canvas);
    this.see = new IntersectionObserver(([entry]) => { this.visible = entry.isIntersecting; this.wake(); });
    this.see.observe(canvas);
    this.toss.push(onTheme(() => this.wake()), onQuality(() => { this.look = quality(); this.slow = 0; this.drawn = 0; this.resize(); }));
    if (options.intro) for (const e of ['pointerdown', 'wheel', 'keydown', 'touchstart']) addEventListener(e, () => { this.rush = 4; }, { signal, passive: true }); // in a hurry? it plays faster
    document.addEventListener('visibilitychange', () => this.wake(), { signal });
    this.resize();
  }

  private keep<T extends { dispose(): void }>(thing: T) { this.toss.push(() => thing.dispose()); return thing; }

  private build() {
    const { top, rock, surface, free, rim } = land(), random = dice(29), scene = this.scene;
    const ground = this.keep(new THREE.MeshStandardMaterial({ roughness: 0.95, side: THREE.DoubleSide }));
    ground.onBeforeCompile = s => {
      Object.assign(s.uniforms, this.live);
      s.vertexShader = s.vertexShader.replace('void main() {', groundCode.vertex);
      s.fragmentShader = s.fragmentShader.replace('void main() {', groundCode.head).replace('#include <color_fragment>', groundCode.color)
        .replace('#include <normal_fragment_maps>', groundCode.normal).replace('#include <emissivemap_fragment>', groundCode.glow)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness - (1.0 - flatness) * fine.b * 0.35;');
    };
    for (const g of [top, rock]) { const m = new THREE.Mesh(g, ground); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; scene.add(m); }

    // pines and stones stand where no ball will land
    const trees: THREE.Matrix4[] = [], stones: THREE.Matrix4[] = [], turn = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), camp = spot(-1.35, 0.75, 0);
    const wanted = this.low ? 300 : 560;
    for (let tries = 0; tries < 9000 && (trees.length < wanted || stones.length < 240); tries++) {
      const angle = random() * Math.PI * 2, r = Math.sqrt(random()) * (rim(angle) - 0.12), x = 0.3 + Math.cos(angle) * r, z = 0.3 + Math.sin(angle) * r, y = surface(x, z);
      const steep = Math.hypot(surface(x + 0.05, z) - y, surface(x, z + 0.05) - y) / 0.05, room = free(x, z), high = y / TALL;
      const grove = Math.sin(x * 1.9 + 1) + Math.sin(z * 2.3 + x) + random() * 1.3;
      if (Math.hypot(x - camp.x, z - camp.z) < 0.4) continue;
      if (trees.length < wanted && room > 0.42 && steep < 1.5 && high < 1.12 && grove > 0.35) {
        const tall = (0.26 + random() ** 2 * 0.34) * (1.1 - high * 0.35);
        turn.setFromAxisAngle(up, random() * 7);
        trees.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y - 0.02, z), turn.clone(), new THREE.Vector3(tall, tall * (0.9 + random() * 0.35), tall)));
      } else if (stones.length < 240 && room > 0.2 && random() < 0.35) {
        const wide = 0.02 + random() ** 4 * 0.2;
        turn.setFromEuler(new THREE.Euler(random() - 0.5, random() * 7, random() - 0.5));
        stones.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), turn.clone(), new THREE.Vector3(wide, wide * 0.8, wide)));
      }
    }
    const plant = (shape: THREE.BufferGeometry, material: THREE.MeshStandardMaterial, where: THREE.Matrix4[], color: () => THREE.Color) => {
      const m = this.keep(new THREE.InstancedMesh(this.keep(shape), this.keep(material), where.length));
      where.forEach((at, i) => { m.setMatrixAt(i, at); m.setColorAt(i, color()); });
      m.castShadow = m.receiveShadow = true; m.frustumCulled = false; scene.add(m); return m;
    };
    const grow = (extra: string) => (s: { uniforms: Record<string, THREE.IUniform>; vertexShader: string }) => { 
      s.uniforms.time = this.live.time;
      s.vertexShader = s.vertexShader.replace('void main() {', 'uniform float time; varying vec3 vPlace; varying vec3 vLean; void main() {')
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n vPlace = position + instanceMatrix[3].xyz; vLean = normal; ${extra}`);
    };
    const leaves = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide, envMapIntensity: 0.5 });
    leaves.onBeforeCompile = grow('float gust = sin(time * 1.3 + instanceMatrix[3].x * 1.6 + instanceMatrix[3].z) + 0.4 * sin(time * 3.1 + instanceMatrix[3].z * 4.0); transformed.x += gust * position.y * position.y * 0.02;');
    this.trees = { full: trees.length, mesh: plant(this.look.light ? pine(46, 3) : pine(), leaves, trees, () => new THREE.Color().setHSL(0.2 + random() * 0.16, 0.22, 0.52 + random() * 0.34)) };
    const rough = new THREE.MeshStandardMaterial({ roughness: 0.95 });
    rough.onBeforeCompile = s => {
      grow('')(s); s.uniforms.stone = this.live.stone;
      s.fragmentShader = s.fragmentShader.replace('void main() {', groundCode.head.slice(groundCode.head.indexOf('vec4 three'))).replace('vec4 three', 'uniform sampler2D stone; varying vec3 vPlace; varying vec3 vLean;\nvec4 three')
        .replace('#include <color_fragment>', '#include <color_fragment>\n vec3 lean = normalize(vLean), k = pow(abs(lean), vec3(5.0)); k /= k.x + k.y + k.z; vec4 grain = three(vPlace * 0.45, k); diffuseColor.rgb *= mix(vec3(0.3), vec3(1.25), grain.b) * grain.a;')
        .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + (viewMatrix * vec4(tilt(vPlace * 0.45, k, lean, 1.7), 0.0)).xyz);');
    };
    plant(boulder(), rough, stones, () => new THREE.Color().setHSL(0.09, 0.05, 0.3 + random() * 0.14));

    const solid = (shape: THREE.BufferGeometry, material: THREE.MeshStandardMaterialParameters, at: THREE.Vector3) => {
      const m = new THREE.Mesh(this.keep(shape), this.keep(new THREE.MeshStandardMaterial(material)));
      m.position.copy(at); m.castShadow = m.receiveShadow = true; scene.add(m); return m;
    };
    // a thin mast with a light marks the lowest point
    const base = spot(BOTTOM[0], BOTTOM[1], 0);
    solid(new THREE.CylinderGeometry(0.007, 0.012, 1.15, 10), { color: '#8d9296', metalness: 0.9, roughness: 0.35 }, base.clone().setY(0.57));
    solid(new THREE.SphereGeometry(0.02, 16, 12), { color: '#000', emissive: '#fff1d8', emissiveIntensity: 7 }, base.clone().setY(1.16));
    this.lens.fog.beam.value.set(base.x, 0, base.z, 1);
    // and a lamp marks the start
    camp.y = surface(camp.x, camp.z);
    const lamp = camp.clone().add(new THREE.Vector3(0.12, 0.1, 0.26));
    solid(new THREE.CylinderGeometry(0.006, 0.008, 0.16, 8), { color: '#6d6a66', metalness: 0.8, roughness: 0.4 }, lamp.clone().setY(lamp.y - 0.07));
    solid(new THREE.SphereGeometry(0.02, 14, 10), { color: '#000', emissive: '#ffb45c', emissiveIntensity: 9 }, lamp);
    this.lampLight = new THREE.PointLight('#ff9d4a', 1.1, 2.4, 1.8); this.lampLight.position.copy(lamp).y += 0.12; scene.add(this.lampLight);
    this.lens.fog.lamp.value.copy(lamp);
  }

  private sky() {
    const dome = new THREE.Mesh(this.keep(new THREE.SphereGeometry(40, 32, 20)), this.keep(new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, uniforms: { moon: { value: MOON }, stone: this.live.stone, time: this.live.time, day: this.lens.fog.day },
      vertexShader: 'varying vec3 d; void main() { d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 d; uniform vec3 moon; uniform sampler2D stone; uniform float time, day;
void main() {
  vec3 n = normalize(d); float up = n.y, toMoon = max(0.0, dot(n, moon));
  vec2 uv = n.xz / (abs(n.y) + 0.45); float cloud = smoothstep(0.35, 0.8, texture2D(stone, uv * 0.1 + time * 0.0012).b * 0.6 + texture2D(stone, uv * 0.27 - time * 0.0016).b * 0.4);
  vec3 night = mix(vec3(0.0075, 0.0105, 0.0145), vec3(0.0028, 0.0038, 0.006), smoothstep(-0.3, 0.6, up)) + vec3(0.01, 0.014, 0.02) * cloud * (0.35 + 2.0 * pow(toMoon, 5.0));
  night += vec3(0.6, 0.72, 0.85) * (smoothstep(0.9982, 0.9986, toMoon) * 2.2 + pow(toMoon, 90.0) * 0.2);
  vec3 bright = mix(vec3(0.72, 0.755, 0.78), vec3(0.36, 0.49, 0.64), smoothstep(-0.35, 0.8, up)) + vec3(0.13, 0.12, 0.1) * cloud * smoothstep(0.9, 0.0, abs(up)) + vec3(1.0, 0.8, 0.55) * (pow(toMoon, 12.0) * 0.25 + smoothstep(0.9975, 0.999, toMoon) * 5.0);
  gl_FragColor = vec4(mix(night, bright, day), 1.0);
}` })));
    dome.renderOrder = -2;
    const random = dice(7), places: number[] = [], bright: number[] = [];
    for (let i = 0; i < 700; i++) {
      const a = random() * Math.PI * 2, up = random() * 1.5 - 0.6, r = Math.sqrt(Math.max(0.05, 1 - Math.min(0.95, up * up))), b = random() ** 3 * 1.3 + 0.12;
      places.push(Math.cos(a) * r * 36, up * 36, Math.sin(a) * r * 36); bright.push(b * 0.8, b, b * 0.98);
    }
    const shape = this.keep(new THREE.BufferGeometry());
    shape.setAttribute('position', new THREE.Float32BufferAttribute(places, 3)).setAttribute('color', new THREE.Float32BufferAttribute(bright, 3));
    const stars = this.stars = new THREE.Points(shape, this.keep(new THREE.PointsMaterial({ vertexColors: true, size: 1.8, sizeAttenuation: false, transparent: true, depthWrite: false })));
    stars.renderOrder = -1;
    return [dome, stars];
  }

  private resize() {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (!w || !h) return;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, this.low ? Math.min(1.25, this.look.sharp) : this.look.sharp));
    if (this.trees) {
      const { mesh, full } = this.trees; mesh.count = Math.round(full * this.look.trees);
      if (this.look.light && mesh.geometry.attributes.position.count > 1700) { mesh.geometry.dispose(); mesh.geometry = this.keep(pine(46, 3)); this.renderer.shadowMap.needsUpdate = true; }
    }
    this.renderer.setSize(w, h, false);
    this.lens.resize(this.canvas.width, this.canvas.height);
    this.lens.glass.size.value.set(w, h);
    this.camera.aspect = w / h;
    this.draw();
    this.wake();
  }

  private wake() {
    cancelAnimationFrame(this.frame);
    this.last = 0;
    if (this.visible && !document.hidden && !this.stopListening.signal.aborted) this.frame = requestAnimationFrame(this.tick);
  }

  private tick = (now: number) => {
    this.frame = requestAnimationFrame(this.tick);
    const raw = this.last ? (now - this.last) / 1000 : 0, still = this.look.level === STILL, gap = Math.min(still ? 0.5 : 0.1, Math.max(0, raw)); // a slow computer shows fewer pictures, not a slower story
    if (still) this.born = 1;
    this.last = now;
    this.turn += (this.wantTurn - this.turn) * Math.min(1, gap * 9);
    this.lean.lerp(this.wantLean, Math.min(1, gap * 3));
    this.poke.z *= Math.exp(-gap * 2.8);
    this.born = Math.min(1, this.born + gap * this.rush / (this.options.intro ? 6 : 2.8));
    if (!this.arrived && this.born >= (this.options.intro ? 0.6 : 0)) { this.arrived = true; this.onArrive?.(); }
    const wanted = theme() === 'day' ? 1 : 0, turning = this.day !== wanted;
    this.day = this.calm ? wanted : this.day + Math.sign(wanted - this.day) * Math.min(Math.abs(wanted - this.day), gap / 1.3);
    if (this.playing) this.advance(gap);
    const flow = this.options.flow && !this.calm && !still ? this.place() : 0, flowing = Math.abs(flow - this.flow) > 0.0005;
    this.flow += (flow - this.flow) * Math.min(1, gap * 11);
    this.waves = this.waves.filter(w => (w.age += gap) < 1.6);
    const busy = this.playing || !this.drawn || this.waves.length || turning || flowing || this.born < 1 || this.poke.z > 0.02 || Math.abs(this.wantTurn - this.turn) + this.lean.distanceTo(this.wantLean) > 0.002;
    if (!busy && (this.calm || now - this.drawn < this.look.rest)) return; // resting: fewer pictures are plenty
    // 60 pictures a second leaves 17 ms for each. If many take longer, everything steps down one level of detail.
    if (busy && raw > 0 && raw < 0.9 && this.age++ > 20) this.slow = raw > 0.05 ? this.slow + 3 : raw > 0.0215 ? this.slow + 1 : Math.max(0, this.slow - 0.4);
    if (this.slow > 22) { this.slow = 0; this.age = 0; lower(); }
    this.drawn = now;
    if (!this.calm && !still) this.lens.fog.time.value = now / 1000 % 3600;
    this.draw();
  };

  /** Where the picture is on the page: 0 when it fills the window, 1 when it is still below, -1 when it has gone. */
  private place() { const b = this.canvas.getBoundingClientRect(); return Math.max(-1, Math.min(1, b.top / Math.max(1, b.height))); }

  private draw() {
    const born = this.calm ? 1 : this.born, time = this.lens.fog.time.value as number, day = soft(0, 1, this.day), night = 1 - day;
    const { distance = 16.5, lift = 0.7, aside = 0, drift, intro, room = 0 } = this.options, w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    // The opening: the island is hidden in a cloud in the middle of the screen. The cloud opens, then the island glides to its place.
    // Scrolling away closes the cloud again, so one part of the page flows into the next.
    const move = intro ? soft(0.36, 0.98, born) : 1, gone = Math.abs(this.flow), wide = aside < 0 ? w > 768 : w > 700 && w > h * 1.15, tablet = intro !== undefined && !wide && w >= 700;
    this.lens.fog.day.value = day;
    this.lens.fog.open.value = (intro ? 0.1 + 0.9 * soft(-0.08, 0.5, born) : 0.45 + 0.55 * soft(0, 1, born)) * (1 - 0.6 * soft(0.15, 1, gone));
    this.lens.fog.thick.value = 0.8 + 0.5 * (1 - move);
    this.lens.fog.beam.value.w = 1 + (1 - move) * 0.6;
    this.sun.color.set('#b9d2ec').lerp(new THREE.Color('#ffe9cc'), day); this.sun.intensity = 3.7 + day * 1.0;
    this.fill.color.set('#7f98b4').lerp(new THREE.Color('#c9dcf0'), day); this.fill.groundColor.set('#0a0908').lerp(new THREE.Color('#6d665c'), day); this.fill.intensity = 0.5 + day * 1.05;
    this.scene.environmentIntensity = 0.14 + day * 0.3; this.lampLight.intensity = 1.1 * night + 0.05;
    this.stars.visible = night > 0.02; (this.stars.material as THREE.PointsMaterial).opacity = night;
    this.camera.setViewOffset(w, h, -w * (wide ? aside * move : 0), (intro !== undefined && !wide ? -h * (tablet ? 0.078 : 0.085) * move : 0) + this.flow * h * 0.3, w, h);
    // step back until the whole island fits into its part of the picture
    const fit = Math.max(distance * Math.max(1, (tablet ? 1.5 : 1.25) / this.camera.aspect), wide && room ? 21.5 / (room * this.camera.aspect) : 0);
    const far = fit * (0.93 + 0.07 * move) + (intro ? 0 : (1 - soft(0, 1, born)) * 2) + gone * 2.5;
    const angle = Math.PI * 0.75 - this.turn + this.lean.x + (1 - move) * 1.25 + this.flow * 0.45 + (drift && !this.calm ? Math.sin(time * 0.06) * 0.5 : 0);
    const up = lift + this.lean.y - (1 - move) * 0.2 - this.flow * 0.16;
    this.camera.position.set(0.2 + Math.cos(angle) * far * Math.cos(up), far * Math.sin(up), 0.2 + Math.sin(angle) * far * Math.cos(up));
    this.camera.lookAt(0.2, drift ? -0.5 : 0.15, 0.2);
    this.camera.updateMatrixWorld();
    for (const h of this.heaven) h.position.copy(this.camera.position); // the sky is always equally far away
    this.trails.forEach((t, i) => {
      const at = this.hop(t.data.path, t.at);
      t.ball.position.copy(at);
      if (t.streak) {
        const next = t.pointAt.findIndex(b => b > t.at), last = t.pointAt.length - 1, part = next < 0 ? 1 : next ? (next - 1 + (t.at - t.pointAt[next - 1]) / (t.pointAt[next] - t.pointAt[next - 1])) / last : 0;
        t.streak.geometry.setDrawRange(0, Math.floor(part * last * 3) * 36);
      }
      this.lens.fog.balls.value[i].copy(at);
    });
    for (let i = 0; i < WAVES; i++) {
      const w = this.waves[i], screen = this.lens.glass.waves.value[i] as THREE.Vector4, ring = this.live.rings.value[i] as THREE.Vector4;
      if (!w) { screen.w = ring.w = 0; continue; }
      const p = w.at.clone().project(this.camera);
      screen.set(p.x / 2 + 0.5, p.y / 2 + 0.5, w.age, w.power); ring.set(w.at.x, w.at.y, w.at.z, w.age + 0.01);
    }
    this.lens.glass.pointer.value.copy(this.poke); this.lens.glass.paned.value = intro ? soft(0.6, 0.85, born) : 1;
    const frame = this.panes.length ? this.canvas.getBoundingClientRect() : null;
    for (let i = 0; i < PANES; i++) {
      const pane = this.panes[i], to = this.lens.glass.panes.value[i] as THREE.Vector4;
      if (!pane || !frame) { to.z = 0; continue; }
      const b = pane.getBoundingClientRect();
      to.set(b.left + b.width / 2 - frame.left, frame.bottom - b.top - b.height / 2, b.width / 2, b.height / 2);
    }
    this.lens.render(this.scene, this.camera);
    this.onLabels?.({ start: this.onScreen(spot(0, 0, height(0, 0))), goal: this.onScreen(spot(BOTTOM[0], BOTTOM[1], 1.2)) });
  }

  private onScreen(p: THREE.Vector3): [number, number] {
    p.project(this.camera);
    return [(p.x + 1) / 2 * this.canvas.clientWidth, (1 - p.y) / 2 * this.canvas.clientHeight];
  }

  /** Where the ball is. "at" may be between two rounds: then it is in the middle of a hop. */
  private hop(path: Weights[], at: number) {
    const i = Math.max(0, Math.min(path.length - 2, Math.floor(at))), t = Math.max(0, Math.min(1, at - i));
    const a = path[i][0] + (path[i + 1][0] - path[i][0]) * t, b = path[i][1] + (path[i + 1][1] - path[i][1]) * t;
    const far = Math.hypot(path[i + 1][0] - path[i][0], path[i + 1][1] - path[i][1]);
    const straight = height(path[i][0], path[i][1]) * (1 - t) + height(path[i + 1][0], path[i + 1][1]) * t;
    return spot(a, b, Math.max(straight, height(a, b)) + Math.sin(t * Math.PI) * Math.min(1.5, far * 0.12) + 0.14);
  }

  private add(data: Try): Trail {
    const pointAt: number[] = [], places: THREE.Vector3[] = [];
    for (let i = 0; i < data.path.length - 1; i++) {
      const parts = Math.max(3, Math.min(60, Math.ceil(Math.hypot(data.path[i + 1][0] - data.path[i][0], data.path[i + 1][1] - data.path[i][1]) * 8)));
      for (let k = 0; k < parts; k++) {
        const p = this.hop(data.path, i + k / parts);
        if (!places.length || p.distanceTo(places.at(-1)!) > 0.05) { places.push(p); pointAt.push(i + k / parts); }
      }
    }
    const c = new THREE.Color(data.color);
    const streak = places.length > 2 ? new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(places), (places.length - 1) * 3, 0.0085, 6), new THREE.MeshBasicMaterial({ color: c.clone().multiplyScalar(1.7), transparent: true, opacity: 0.9 })) : null;
    if (streak) { streak.frustumCulled = false; streak.geometry.setDrawRange(0, 0); this.scene.add(streak); }
    const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 28), orb(data.color, this.live.time, this.lens.fog.day, this.look.orb));
    ball.scale.setScalar(0.23); ball.renderOrder = 2;
    const trail = { data, at: 0, ball, streak, pointAt }, slot = this.trails.push(trail) - 1;
    this.lens.fog.colors.value[slot].set(c.r, c.g, c.b);
    this.scene.add(ball);
    return trail;
  }

  private advance(gap: number) {
    const { trail, done } = this.playing!, end = trail.data.path.length - 1;
    const speed = trail.at < 1 ? 1.05 : trail.at < 6 ? 3.4 : Math.max(17, end / 2.6); // the first hops are the interesting ones
    const before = Math.floor(trail.at);
    trail.at = Math.min(end, trail.at + gap * speed);
    const now = Math.floor(trail.at);
    if (now !== before) {
      this.onRound?.(now);
      const a = trail.data.path[now - 1], b = trail.data.path[now], far = Math.hypot(a[0] - b[0], a[1] - b[1]) * SPREAD;
      if (far > 0.09) { // a landing you can feel
        if (this.waves.length >= WAVES) this.waves.shift();
        this.waves.push({ at: spot(b[0], b[1], height(b[0], b[1])), age: 0, power: Math.min(1, 0.25 + far * 0.35) });
      }
    }
    if (trail.at >= end) { this.playing = null; done(); }
  }

  /** Send a ball down the hill. Resolves when it has finished. */
  play(data: Try) {
    if (this.trails.length >= 8) this.clear();
    const trail = this.add(data);
    trail.ball.position.copy(this.hop(data.path, 0));
    if (this.calm) { trail.at = data.path.length - 1; this.draw(); return Promise.resolve(); }
    return new Promise<void>(done => { this.playing = { trail, done }; });
  }

  clear() {
    this.playing = null;
    for (const t of this.trails) {
      for (const m of [t.ball, t.streak]) if (m) { this.scene.remove(m); m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
    }
    this.trails = [];
    this.lens.fog.balls.value.forEach((b: THREE.Vector3) => b.set(0, -50, 0));
    this.draw();
  }

  destroy() {
    this.stopListening.abort();
    cancelAnimationFrame(this.frame);
    this.watch.disconnect();
    this.see.disconnect();
    this.clear();
    this.toss.forEach(t => t());
    this.renderer.dispose();
  }
}
