const $ = s => document.querySelector(s);
const make = (tag, attrs = {}, text) => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const k in attrs) el.setAttribute(k, attrs[k]);
  if (text !== undefined) el.textContent = text;
  return el;
};
const colour = t => `var(--s${t.slot})`;
const percent = t => (t.right / CHECK.length * 100).toFixed(1).replace('.0', '') + '%';
let done = [], playing = 0;

// ---------- the hill ----------
const hill = new Hill($('.hill canvas'));
hill.onDraw = () => {
  for (const [name, a, b, h] of [['start', 0, 0, hill.heightAt(0, 0)], ['goal', 1.4, 1.45, 0], ['top', -2, 10.5, hill.heightAt(-2, 10.5)]]) {
    const [x, y] = hill.place(a, b, h), el = $(`.pin.${name}`);
    el.style.left = Math.max(4, Math.min(x, hill.w - el.offsetWidth - 4)) + 'px';
    el.style.top = y + 'px';
  }
};

// ---------- the dots ----------
const px = x => 220 + x / 4.4 * 220, py = y => 170 - y / 4.4 * 170;
for (const d of CHECK) $('.dots').append(make('circle', {cx: px(d[0]), cy: py(d[1]), r: 5, style: `fill:var(--s${d[2] + 1})`}));
function drawBoundary(w) {
  const size = Math.hypot(w[0], w[1]) || 1, a = w[0] / size, b = w[1] / size, c = w[2] / size, x = -a * c, y = -b * c;
  const at = {x1: px(x - b * 20), y1: py(y + a * 20), x2: px(x + b * 20), y2: py(y - a * 20), visibility: size === 1 && !w[0] ? 'hidden' : 'visible'};
  for (const k in at) $('.boundary').setAttribute(k, at[k]);
}

// ---------- the graph, used in the notebook and in the lesson ----------
const X = i => 52 + i / (ROUNDS - 1) * 372, Y = v => 262 - (Math.min(v, 0.9) - 0.2) / 0.7 * 236;
function drawGraph(svg, tries, upTo = ROUNDS) {
  svg.replaceChildren();
  const up = svg.appendChild(make('g', {class: 'up'})), across = svg.appendChild(make('g', {class: 'across'}));
  up.append(make('path', {class: 'arrow', d: 'M44 262V26m-6 9 6-9 6 9'}), make('text', {x: 56, y: 22}, 'more mistakes'), make('text', {x: 56, y: 256}, 'fewer mistakes'));
  across.append(make('path', {class: 'arrow', d: 'M44 270H424m-9-6 9 6-9 6'}), make('text', {x: 44, y: 291}, 'start of practice'), make('text', {x: 424, y: 291, 'text-anchor': 'end'}, 'end of practice'));
  // name each line at its end, pushed apart so the names never overlap
  const ends = tries.map(t => ({t, y: Y(t.score[upTo - 1])})).sort((a, b) => a.y - b.y);
  ends.forEach((e, i) => { e.at = i ? Math.max(e.y, ends[i - 1].at + 19) : e.y; });
  const over = Math.max(0, (ends.at(-1)?.at ?? 0) - 262);
  ends.forEach(e => { e.at -= over; });
  for (const {t, y, at} of ends) {
    const g = make('g', {class: 'line', 'data-name': t.name});
    g.append(make('polyline', {points: t.score.slice(0, upTo).map((v, i) => `${X(i)},${Y(v)}`).join(' '), style: `stroke:${colour(t)}`}));
    if (upTo === ROUNDS) {
      g.append(make('path', {class: 'lead', d: `M${X(ROUNDS - 1) + 4} ${y}L438 ${at}`}), make('circle', {cx: X(ROUNDS - 1), cy: y, r: 5, style: `fill:${colour(t)}`}),
        make('text', {x: 442, y: at + 5, class: 'name'}, t.name));
    }
    svg.append(g);
  }
}

// ---------- the notebook ----------
const best = () => done.reduce((a, b) => (b.right > a.right ? b : a));
function drawNotebook() {
  $('.notebook tbody').replaceChildren(...TRIES.map((_, i) => {
    const row = document.createElement('tr'), t = done[i], cells = [0, 1, 2].map(() => row.appendChild(document.createElement('td')));
    if (t) {
      cells[0].appendChild(document.createElement('i')).style.background = colour(t);
      cells[0].append(t.name + ' steps');
      cells[1].textContent = `${t.right} of ${CHECK.length}`;
      cells[2].textContent = t.tag === 'the winner' && t !== best() ? 'very quick' : t.tag;
      if (done.length > 1 && t === best()) { row.className = 'best'; cells[2].textContent = 'best so far'; }
    }
    return row;
  }));
  drawGraph($('.notebook .graph'), done);
  $('.verdict').textContent = !done.length ? 'Empty for now. Pick a step size on the hill and I will write down what happens.'
    : done.length === 1 ? `${done[0].name} steps got ${done[0].right} of 200 right. Is that good? Try another size so we can compare.`
      : `I have written down ${done.length} tries. ${best().name} steps did best: ${best().right} of 200 right. To repeat it, use ${best().name.toLowerCase()} steps again.`;
  $('.again').hidden = !done.length;
  $('.ask-hint').textContent = done.length < 2 ? 'First, try at least two step sizes on the hill.' : `Ready: ${done.length} tries to explain.`;
  $('.write').disabled = done.length < 2;
}

// ---------- playing a try ----------
function play(t) {
  const mine = ++playing;
  const trail = {path: t.path, slot: t.slot, at: 0};
  hill.trails = [...done.map(d => ({path: d.path, slot: d.slot, at: ROUNDS})), trail];
  buttons.forEach(b => { b.disabled = true; });
  $('.say').textContent = `${t.name} steps. Off it goes...`;
  const finish = () => {
    trail.at = ROUNDS;
    done.push(t);
    hill.draw(); drawBoundary(t.path[ROUNDS]); drawNotebook(); setButtons();
    $('.say').replaceChildren(Object.assign(document.createElement('b'), {textContent: `${t.right} of 200 right. `}), t.lesson);
  };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return finish();
  let last;
  const frame = now => {
    if (mine !== playing) return;
    // the first hops are the interesting ones, so they play slowly
    const speed = trail.at < 1 ? 1.1 : trail.at < 6 ? 3.2 : 17;
    // the first frame only starts the clock; time must never run backwards
    trail.at += Math.max(0, Math.min(50, now - (last ?? now))) / 1000 * speed;
    last = now;
    if (trail.at >= ROUNDS) return finish();
    hill.draw();
    drawBoundary(t.path[Math.ceil(trail.at)]);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
const buttons = TRIES.map(t => {
  const b = document.createElement('button');
  b.type = 'button';
  b.append(Object.assign(document.createElement('span'), {className: 'foot', style: `width:${0.35 + t.slot * 0.27}rem;background:${colour(t)}`}), t.name);
  b.addEventListener('click', () => play(t));
  $('.sizes').append(b);
  return b;
});
function setButtons() { buttons.forEach((b, i) => { b.disabled = done.includes(TRIES[i]); }); }
function reset() {
  playing++;
  done = []; hill.trails = [];
  $('.say').textContent = 'Start with Tiny, then try Big and Giant.';
  $('.answer').hidden = true;
  hill.draw(); drawBoundary([0, 0, 0]); drawNotebook(); setButtons();
}
$('.again').addEventListener('click', () => { reset(); $('.hero').scrollIntoView(); });
reset();

// ---------- how to read the graph ----------
const LESSON = [
  ['across', 'Read it left to right, like a sentence.', 'The left edge is the first round of practice. The right edge is the last one, round 40.'],
  ['up', 'High is bad. Low is good.', 'The height is the mistake score: how wrong the computer still is. Textbooks call it "loss". A line going down means it is learning.'],
  ['line', 'One line is one try.', 'Each try used a different step size. Tiny goes down so slowly that it runs out of time. Giant starts high because its first jump went too far.'],
  ['win', 'So who won?', 'Look at the right edge and find the lowest line. That is Big. It dropped fast and stayed low, so Big is the step size to use.'],
];
drawGraph($('.lesson .graph'), TRIES);
const tabs = LESSON.map(([part, title, text], i) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.append(Object.assign(document.createElement('b'), {textContent: title}), Object.assign(document.createElement('span'), {textContent: text}));
  b.addEventListener('click', () => {
    $('.lesson').dataset.show = part;
    tabs.forEach((t, k) => t.setAttribute('aria-pressed', k === i));
  });
  $('.points').append(b);
  return b;
});
tabs[0].click();

// ---------- Gemini, with the visitor's own key ----------
keepGeminiKey($('#gemini'));
let appKey = null;
$('.ask').addEventListener('submit', async e => {
  e.preventDefault();
  const box = $('.written');
  $('.write').disabled = $('.again').disabled = true;
  $('.answer').hidden = false;
  box.textContent = 'Gemini is writing. This takes a few seconds...';
  try {
    appKey ??= (await callApi('keys', {name: 'website demo', scopes: ['document']})).key;
    const answer = await callApi('document', {
      experiment: 'Teaching a computer to tell blue dots from orange dots', metric: 'accuracy',
      runs: done.map(t => ({name: `${t.name} steps`, params: {step_size_learning_rate: t.rate, rounds: ROUNDS},
        metrics: {accuracy: t.right / CHECK.length, mistake_score: t.score}})),
    }, appKey, $('#gemini').value.trim());
    showMarkdown(box, answer.explanation);
  } catch (error) {
    if (error.code === 'invalid_key') appKey = null;
    box.textContent = error.message;
  }
  $('.write').disabled = $('.again').disabled = false;
});
