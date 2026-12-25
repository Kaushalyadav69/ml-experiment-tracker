// Buttons lean towards the pointer when it comes near, and the light on their glass follows it.
const REACH = 46, near = new Set<HTMLElement>();
let x = 0, y = 0, frame = 0, all: { el: HTMLElement; box: DOMRect }[] = [], measured = 0;

function pull() {
  frame = 0;
  if (performance.now() - measured > 250) { // measuring is slow, so it is not done for every movement
    measured = performance.now();
    all = [...document.querySelectorAll<HTMLElement>('.button:not(:disabled), .hold-button, .sizes button:not(:disabled), .theme')].map(el => {
      const b = el.getBoundingClientRect(), [dx, dy] = (el.dataset.pull ?? '0,0').split(',').map(Number);
      return { el, box: new DOMRect(b.x - dx, b.y - dy, b.width, b.height) };
    });
  }
  for (const { el, box } of all) {
    const dx = x - box.x - box.width / 2, dy = y - box.y - box.height / 2;
    if (Math.abs(dx) < box.width / 2 + REACH && Math.abs(dy) < box.height / 2 + REACH) {
      const mx = Math.max(-11, Math.min(11, dx * 0.2)), my = Math.max(-9, Math.min(9, dy * 0.28));
      el.dataset.pull = `${mx},${my}`; el.style.translate = `${mx}px ${my}px`; near.add(el);
      el.style.setProperty('--gx', `${x - box.x - mx}px`); el.style.setProperty('--gy', `${y - box.y - my}px`); el.dataset.near = '';
    } else if (near.delete(el)) free(el);
  }
}
function free(el: HTMLElement) { el.style.translate = ''; delete el.dataset.near; delete el.dataset.pull; }

if (matchMedia('(hover: hover) and (pointer: fine)').matches && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  addEventListener('pointermove', e => { x = e.clientX; y = e.clientY; if (!frame) frame = requestAnimationFrame(pull); }, { passive: true });
  addEventListener('scroll', () => { measured = 0; }, { passive: true });
  document.addEventListener('pointerleave', () => { near.forEach(free); near.clear(); });
}
