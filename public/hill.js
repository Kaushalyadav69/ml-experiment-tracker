// Draws the model's real "mistake hill" on a canvas, in 3D, without a library.
// Left-right and front-back are two numbers the model can change. Height is how wrong it is.
class Hill {
  static MIN = -2.6; static MAX = 12; static CELLS = 54;

  constructor(canvas) {
    this.canvas = canvas;
    this.turn = -0.62;
    this.tilt = 0.74;
    const n = Hill.CELLS;
    this.heights = Array.from({length: n + 1}, (_, i) =>
      Array.from({length: n + 1}, (_, j) => this.heightAt(this.value(i), this.value(j))));
    let grab = null;
    canvas.addEventListener('pointerdown', e => { grab = [e.clientX, this.turn]; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', e => { if (grab) { this.turn = grab[1] + (e.clientX - grab[0]) / 220; this.draw(); } });
    for (const end of ['pointerup', 'pointercancel']) canvas.addEventListener(end, () => { grab = null; });
    new ResizeObserver(() => this.draw()).observe(canvas);
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => this.draw());
    this.trails = [];
  }
  value(i) { return Hill.MIN + i / Hill.CELLS * (Hill.MAX - Hill.MIN); }
  // Logarithm, so the shallow valley and the steep walls both fit in the picture.
  heightAt(a, b) {
    const m = mistakes([a, b, 0], TRAIN);
    return Math.max(0, Math.min(1, Math.log(m / 0.27) / Math.log(3.8 / 0.27)));
  }
  // Model numbers and height -> a point on the screen.
  place(a, b, h) {
    const scale = v => (v - Hill.MIN) / (Hill.MAX - Hill.MIN) * 2 - 1;
    const x = scale(a), z = scale(b), c = Math.cos(this.turn), s = Math.sin(this.turn);
    const rx = x * c - z * s, rz = x * s + z * c, y = h * 0.95 - 0.3;
    const depth = rz * Math.cos(this.tilt) + 4.4 - y * Math.sin(this.tilt);
    const zoom = this.size * 1.32 / depth;
    return [this.w / 2 + rx * zoom, this.h * 0.53 - (y * Math.cos(this.tilt) + rz * Math.sin(this.tilt)) * zoom, depth];
  }
  draw() {
    const {canvas} = this, box = canvas.getBoundingClientRect(), ratio = Math.min(2, devicePixelRatio || 1);
    if (!box.width) return;
    this.w = box.width; this.h = box.height; this.size = Math.min(this.w, this.h * 1.24);
    canvas.width = this.w * ratio; canvas.height = this.h * ratio;
    const g = canvas.getContext('2d'), css = getComputedStyle(canvas), n = Hill.CELLS;
    g.scale(ratio, ratio);
    const rgb = name => css.getPropertyValue(name).trim().match(/\w\w/g).map(x => parseInt(x, 16));
    const low = rgb('--low'), mid = rgb('--mid'), high = rgb('--high');
    const points = this.heights.map((row, i) => row.map((h, j) => this.place(this.value(i), this.value(j), h)));
    const tiles = [];
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const p = [points[i][j], points[i + 1][j], points[i + 1][j + 1], points[i][j + 1]];
      tiles.push([p[0][2] + p[2][2], i, j, p]);
    }
    tiles.sort((a, b) => b[0] - a[0]);
    g.lineWidth = 0.8;
    for (const [, i, j, p] of tiles) {
      const H = this.heights, h = (H[i][j] + H[i + 1][j + 1]) / 2;
      const light = 1 + (H[i][j] - H[i + 1][j] + (H[i][j] - H[i][j + 1]) * 0.5) * 2.2;
      const [from, to, t] = h < 0.4 ? [low, mid, h / 0.4] : [mid, high, (h - 0.4) / 0.6];
      const shade = Math.max(0.74, Math.min(1.1, light));
      g.fillStyle = g.strokeStyle = `rgb(${from.map((v, k) => Math.min(255, (v + (to[k] - v) * t) * shade)).join()})`;
      g.beginPath();
      p.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.closePath(); g.fill(); g.stroke();
      this.contour(g, [H[i][j], H[i + 1][j], H[i + 1][j + 1], H[i][j + 1]], p);
    }
    this.flag(g, css);
    for (const t of this.trails) this.trail(g, css, t);
    this.onDraw?.();
  }
  // Lines of equal height, like on a hiking map.
  contour(g, h, p) {
    const STEP = 1 / 13, top = Math.max(...h);
    for (let level = Math.ceil(Math.min(...h) / STEP) * STEP; level < top; level += STEP) {
      const cut = [];
      for (let k = 0; k < 4; k++) {
        const m = (k + 1) % 4;
        if ((h[k] < level) === (h[m] < level)) continue;
        const t = (level - h[k]) / (h[m] - h[k]);
        cut.push([p[k][0] + (p[m][0] - p[k][0]) * t, p[k][1] + (p[m][1] - p[k][1]) * t]);
      }
      if (cut.length < 2) continue;
      g.strokeStyle = 'rgba(20, 60, 50, .26)'; g.lineWidth = 1.1;
      g.beginPath(); g.moveTo(...cut[0]); g.lineTo(...cut[1]); g.stroke(); g.lineWidth = 0.8;
    }
  }
  flag(g, css) {
    const [x, y] = this.place(1.4, 1.45, 0.02), tall = this.size * 0.12;
    g.strokeStyle = css.getPropertyValue('--ink'); g.lineWidth = 2.5; g.lineCap = 'round';
    g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - tall); g.stroke();
    g.fillStyle = css.getPropertyValue('--flag');
    g.beginPath(); g.moveTo(x, y - tall); g.lineTo(x + tall * 0.62, y - tall * 0.76); g.lineTo(x, y - tall * 0.5); g.fill();
  }
  // A ball that hops from round to round. "at" can be between two rounds.
  hop(path, at) {
    const i = Math.min(path.length - 2, Math.floor(at)), t = Math.min(1, at - i), a = path[i], b = path[i + 1];
    const mix = k => a[k] + (b[k] - a[k]) * t, far = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ground = this.heightAt(a[0], a[1]) * (1 - t) + this.heightAt(b[0], b[1]) * t;
    return this.place(mix(0), mix(1), Math.max(ground, this.heightAt(mix(0), mix(1))) + Math.sin(t * Math.PI) * Math.min(0.55, far * 0.05) + 0.015);
  }
  trail(g, css, {path, slot, at}) {
    const line = [];
    for (let i = 0; i < Math.min(at, path.length - 1); i++) {
      const far = Math.hypot(path[i + 1][0] - path[i][0], path[i + 1][1] - path[i][1]), parts = far > 0.6 ? 14 : 2;
      for (let k = 0; k < parts && i + k / parts <= at; k++) line.push(this.hop(path, i + k / parts));
    }
    const ball = this.hop(path, at), colour = css.getPropertyValue(`--s${slot}`);
    g.lineJoin = g.lineCap = 'round';
    for (const [width, ink] of [[7, css.getPropertyValue('--sheet')], [3.5, colour]]) {
      g.lineWidth = width; g.strokeStyle = ink; g.beginPath();
      [...line, ball].forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.stroke();
    }
    g.beginPath(); g.arc(ball[0], ball[1], 10, 0, 7); g.fillStyle = colour; g.fill();
    g.lineWidth = 3; g.strokeStyle = css.getPropertyValue('--sheet'); g.stroke();
  }
}
