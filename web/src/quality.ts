// How much detail this computer can draw at a steady 60 pictures a second.
// 0 is everything. Each step draws a smaller picture and thinner fog, but the scene stays the same.
// It starts with a guess from the graphics card's name, then goes down if the pictures come too slowly.
const listeners = new Set<() => void>();
const saved = () => { try { return sessionStorage.getItem('level'); } catch { return null; } };
let level = saved() === null ? -1 : Number(saved());

export const LEVELS = [
  { sharp: 1.5, steps: 26, fog: 0.4, smooth: 4, trees: 1, light: false, shadow: 2048, rest: 15, small: 1.75, orb: 20 },
  { sharp: 1, steps: 17, fog: 0.34, smooth: 4, trees: 1, light: true, shadow: 1024, rest: 15, small: 1.25, orb: 14 },
  { sharp: 0.8, steps: 12, fog: 0.27, smooth: 2, trees: 0.75, light: true, shadow: 1024, rest: 30, small: 1, orb: 11 },
  { sharp: 0.55, steps: 8, fog: 0.22, smooth: 0, trees: 0.5, light: true, shadow: 512, rest: 48, small: 0.8, orb: 8 },
  // no working graphics card: draw a picture only when something changes, and skip the opening
  { sharp: 0.45, steps: 6, fog: 0.2, smooth: 0, trees: 0.4, light: true, shadow: 512, rest: Infinity, small: 0.8, orb: 8 },
];
export const STILL = 4;

function set(next: number, keep = true) {
  level = next; document.documentElement.dataset.level = String(level);
  if (keep) try { sessionStorage.setItem('level', String(level)); } catch { /* storage may be blocked */ }
}
/** Call once a renderer exists: the card's name gives a good first guess. */
export function quality(gl?: WebGLRenderingContext | WebGL2RenderingContext) {
  if (level < 0 && gl) {
    const info = gl.getExtension('WEBGL_debug_renderer_info'), name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    const none = /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name), old = /HD Graphics|GMA|GeForce (GT |GTS|8|9|[2-7]\d\dM?\b|MX1)|Radeon(\(TM\))? (HD|R[2-5])|Mali-[4T]|Adreno.*[345]\d\d\b/i.test(name);
    set(none ? STILL : old ? 2 : /Intel|Iris|UHD|Vega|Radeon(\(TM\))? Graphics|MX\d|Mali|Adreno|PowerVR/i.test(name) || matchMedia('(pointer: coarse)').matches ? 1 : 0, false);
  }
  return { ...LEVELS[Math.max(0, level)], level: Math.max(0, level) };
}
export function lower() { if (level >= LEVELS.length - 1) return false; set(level + 1); listeners.forEach(f => f()); return true; }
export const onQuality = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
if (level >= 0) set(level);
