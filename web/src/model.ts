// The model that learns in the browser: logistic regression, the same maths as example.py.
import { CHECK, TRAIN } from './data';

export type Weights = [number, number, number];
export interface Lesson { name: string; rate: number; color: string; said: string }
export interface Try { name: string; rate: number; color: string; path: Weights[]; mistakes: number[]; right: number[] }

export const ROUNDS = 40;
export const RUN_COLORS = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'];
export const LESSONS: Lesson[] = [
  { name: 'Tiny', rate: 0.01, color: RUN_COLORS[0], said: 'It barely moved. Tiny steps are safe, but practice ended long before it reached the bottom.' },
  { name: 'Small', rate: 0.05, color: RUN_COLORS[1], said: 'Better, but still on the slope when practice ended. It needed more time.' },
  { name: 'Medium', rate: 0.2, color: RUN_COLORS[2], said: 'Nearly at the bottom. A little more practice would finish the job.' },
  { name: 'Big', rate: 1, color: RUN_COLORS[3], said: 'Just right. It reached the bottom quickly and stayed there.' },
  { name: 'Giant', rate: 20, color: RUN_COLORS[4], said: 'Too big! It jumped over the valley, landed up the other side, and had to come back.' },
];

const guess = (w: Weights, d: number[]) => 1 / (1 + Math.exp(-Math.max(-60, Math.min(60, w[0] * d[0] + w[1] * d[1] + w[2]))));

/** Mistake score: 0 is perfect, higher is more wrong. Textbooks call it "loss". */
export const mistakeScore = (w: Weights, dots = TRAIN) => -dots.reduce((sum, d) =>
  sum + Math.log(Math.max(1e-12, d[2] ? guess(w, d) : 1 - guess(w, d))), 0) / dots.length;

function practise(w: Weights, rate: number): Weights {
  const slope = [0, 0, 0];
  for (const d of TRAIN) {
    const miss = guess(w, d) - d[2];
    slope[0] += miss * d[0]; slope[1] += miss * d[1]; slope[2] += miss;
  }
  return w.map((v, i) => v - rate * slope[i] / TRAIN.length) as Weights;
}

export function learn({ name, rate, color }: { name: string; rate: number; color: string }, rounds = ROUNDS): Try {
  const path: Weights[] = [[0, 0, 0]];
  for (let i = 0; i < rounds; i++) path.push(practise(path[i], rate));
  const after = path.slice(1);
  return {
    name, rate, color, path,
    mistakes: after.map(w => mistakeScore(w, CHECK)),
    right: after.map(w => CHECK.filter(d => (guess(w, d) > 0.5) === Boolean(d[2])).length / CHECK.length),
  };
}
