// The model: logistic regression, the same maths as example.py.
const TRIES = [
  {name: 'Tiny', rate: 0.01, slot: 1, lesson: 'It barely moved. Tiny steps are safe, but practice ended long before it reached the bottom.', tag: 'still coming down'},
  {name: 'Small', rate: 0.05, slot: 2, lesson: 'Better, but still on the slope when practice ended. It needed more time.', tag: 'getting there'},
  {name: 'Medium', rate: 0.2, slot: 3, lesson: 'Nearly at the bottom. A little more practice would finish the job.', tag: 'almost there'},
  {name: 'Big', rate: 1, slot: 4, lesson: 'Just right. It reached the bottom quickly and stayed there.', tag: 'the winner'},
  {name: 'Giant', rate: 20, slot: 5, lesson: 'Too big! It jumped right over the valley, landed up the other side, and had to come back.', tag: 'jumped too far'},
];
const ROUNDS = 40;

function guess(w, d) {
  const z = w[0] * d[0] + w[1] * d[1] + w[2];
  return 1 / (1 + Math.exp(-Math.max(-60, Math.min(60, z))));
}
// Mistake score: 0 is perfect, higher is more wrong. Textbooks call it "loss".
const mistakes = (w, dots) => -dots.reduce((sum, d) =>
  sum + Math.log(Math.max(1e-12, d[2] ? guess(w, d) : 1 - guess(w, d))), 0) / dots.length;

function practise(w, rate) {
  const slope = [0, 0, 0];
  for (const d of TRAIN) {
    const miss = guess(w, d) - d[2];
    slope[0] += miss * d[0]; slope[1] += miss * d[1]; slope[2] += miss;
  }
  return w.map((v, i) => v - rate * slope[i] / TRAIN.length);
}
// Work out every round of every try once; the page then plays them back.
for (const t of TRIES) {
  t.path = [[0, 0, 0]];
  for (let i = 0; i < ROUNDS; i++) t.path.push(practise(t.path[i], t.rate));
  t.score = t.path.slice(1).map(w => mistakes(w, CHECK));
  t.right = CHECK.filter(d => (guess(t.path[ROUNDS], d) > 0.5) === Boolean(d[2])).length;
}
