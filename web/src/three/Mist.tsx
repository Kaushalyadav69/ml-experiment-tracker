import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { onTheme, theme } from '../theme';
import { quality, STILL } from '../quality';
import { cloud } from './cloud';

/** Fog behind the whole page. Near layers move faster than far ones when you scroll. */
export default function Mist() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false }); } catch { return; }
    const noise = cloud(), look = { noise: { value: noise }, size: { value: new THREE.Vector2() }, time: { value: 0 }, scroll: { value: 0 }, day: { value: 0 } };
    const quad = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: look, transparent: true, depthTest: false, blending: THREE.NoBlending, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `varying vec2 vUv; uniform sampler3D noise; uniform vec2 size; uniform float time, scroll, day;
void main() {
  vec2 p = vec2(vUv.x * size.x / size.y, vUv.y); float clear = 1.0, light = 0.0, jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  for (int i = 0; i < 9; i++) { // from the nearest layer to the farthest
    float deep = (float(i) + 0.5) / 9.0, near = 1.0 - deep * 0.75; vec3 q = vec3((p.x - 0.8) * (0.3 + deep * 0.45) + time * 0.012 * near, p.y * (0.42 + deep * 0.5) - scroll * near * 0.42, deep * 0.55 + time * 0.006);
    float n = texture(noise, q).r * 0.68 + texture(noise, q * 2.9 + 0.3).r * 0.32, over = texture(noise, q + vec3(-0.05, 0.07, 0.0)).r;
    float a = smoothstep(0.5, 0.86, n) * 0.2; light += clear * a * (0.35 + 0.95 * smoothstep(0.75, 0.3, over)); clear *= 1.0 - a;
  }
  float a = (1.0 - clear) * mix(0.62, 0.95, day); vec3 c = mix(vec3(0.17, 0.2, 0.235), vec3(0.9, 0.93, 0.95), day) * light / max(1.0 - clear, 1e-3);
  c = mix(c, clamp(c, vec3(0.76, 0.79, 0.81), vec3(0.97)), day);
  gl_FragColor = vec4(c * a, a) + (jitter - 0.5) / 255.0;
}` }));
    let frame = 0, drawn = 0, day = theme() === 'day' ? 1 : 0, scroll = scrollY;
    const fit = () => { const w = innerWidth, h = innerHeight; renderer.setSize(Math.ceil(w / 4), Math.ceil(h / 4), false); look.size.value.set(w, h); drawn = 0; };
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      if (scrollY < 4 && drawn) return; // the island covers it
      const moving = Math.abs(scrollY - scroll) > 0.5, want = theme() === 'day' ? 1 : 0;
      if (drawn && day === want && quality().level === STILL) return;
      if (drawn && !moving && day === want && (calm || now - drawn < (quality().level > 1 ? 62 : 32))) return;
      const gap = Math.min(0.05, (now - drawn) / 1000); drawn = now;
      scroll += (scrollY - scroll) * (calm ? 1 : Math.min(1, gap * 9)); day = calm ? want : day + Math.sign(want - day) * Math.min(Math.abs(want - day), gap / 0.9);
      look.time.value = calm ? 5 : now / 1000; look.scroll.value = calm ? 0 : scroll / innerHeight; look.day.value = day;
      quad.render(renderer);
    };
    fit(); addEventListener('resize', fit); const off = onTheme(() => { if (!drawn) drawn = 0; });
    frame = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(frame); removeEventListener('resize', fit); off(); noise.dispose(); (quad.material as THREE.Material).dispose(); quad.dispose(); renderer.dispose(); };
  }, []);
  return <canvas ref={ref} className="mist" aria-hidden="true" />;
}
