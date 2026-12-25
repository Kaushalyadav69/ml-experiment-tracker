import { useRef, useState } from 'react';
import type { NewRun } from '../api';
import type { Hill } from '../three/hill';
import { HillView } from '../three';
import { learn, RUN_COLORS, type Try } from '../model';

const NAMES: [number, string][] = [[0.02, 'Tiny'], [0.1, 'Small'], [0.5, 'Medium'], [5, 'Big'], [Infinity, 'Giant']];

/** Pick a step size, watch the model learn on the hill, then save the try. */
export default function Trainer({ save, busy }: { save: (run: NewRun) => Promise<void>; busy: boolean }) {
  const hill = useRef<Hill>(null), count = useRef(0);
  const [power, setPower] = useState(-1), [rounds, setRounds] = useState(40), [round, setRound] = useState(0);
  const [running, setRunning] = useState(false), [done, setDone] = useState<Try | null>(null);
  const rate = Number((10 ** power).toPrecision(2)), size = NAMES.find(([most]) => rate <= most)![1];
  const start = async () => {
    setRunning(true); setDone(null); setRound(0);
    const t = learn({ name: `${size} steps (${rate})`, rate, color: RUN_COLORS[count.current++ % 8] }, rounds);
    await hill.current?.play(t);
    setRunning(false); setDone(t);
  };
  return (
    <div className="trainer">
      <HillView hill={hill} distance={13} onRound={setRound} />
      <div className="controls">
        <p>The model learns to tell blue dots from orange dots.</p>
        <label className="field"><span>Step size <output>{size}, {rate}</output></span>
          <input type="range" min={-2} max={1.5} step={0.05} value={power} disabled={running} onChange={e => setPower(Number(e.target.value))} aria-valuetext={`${size}, ${rate}`} />
          <small>How much it changes after each mistake. Textbooks call this the learning rate.</small></label>
        <label className="field"><span>Rounds of practice <output>{rounds}</output></span>
          <input type="range" min={5} max={100} step={5} value={rounds} disabled={running} onChange={e => setRounds(Number(e.target.value))} /></label>
        <button type="button" className="button large" disabled={running} onClick={start}>{running ? `Round ${round} of ${rounds}` : done ? 'Train again' : 'Train the model'}</button>
        <div className="outcome" aria-live="polite">{done && <><p><b>{Math.round(done.right.at(-1)! * 200)} of 200 right</b>, with a mistake score of {done.mistakes.at(-1)!.toFixed(2)}.</p>
          <button type="button" className="button second" disabled={busy} onClick={async () => { await save({ name: done.name, params: { learning_rate: done.rate, epochs: done.mistakes.length }, metrics: { val_loss: done.mistakes, val_accuracy: done.right } }); setDone(null); }}>{busy ? 'Saving...' : 'Save this try'}</button></>}</div>
      </div>
    </div>
  );
}
