import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import Chart from '../Chart';
import { useFlow } from '../flow';
import { HillView, Mist, Model } from '../three';
import type { Hill } from '../three/hill';
import { learn, LESSONS, type Try } from '../model';
import CountUp from '../reactbits/CountUp';
import { TopBar, useSession, useTitle } from '../ui';

const right = (t: Try) => Math.round(t.right.at(-1)! * 200);
const READ = [
  ['across', 'Read it left to right, like a sentence.', 'The left edge is the first round of practice. The right edge is the last one, round 40.'],
  ['up', 'High is bad. Low is good.', 'The height is the mistake score: how wrong the computer still is. Textbooks call it "loss". A line going down means it is learning.'],
  ['line', 'One line is one try.', 'Each try used a different step size. Tiny goes down so slowly that it runs out of time. Giant starts high because its first jump went too far.'],
  ['win', 'So who won?', 'Look at the right edge and find the lowest line. That is Big. It dropped fast and stayed low, so Big is the step size to use.'],
];
const CODE = `import mltrack

with mltrack.run("my-model") as run:
    for epoch in range(1, 41):
        run.log(epoch, loss=loss)`;

let opened = false; // the opening plays when someone arrives, not every time they come back to this page

export default function Landing() {
  useTitle('ML Experiment Tracker');
  const { user } = useSession(), hill = useRef<Hill>(null), sizes = useRef<HTMLDivElement>(null);
  const [done, setDone] = useState<Try[]>([]), [playing, setPlaying] = useState<string | null>(null), [round, setRound] = useState(0);
  const page = useRef<HTMLDivElement>(null);
  useFlow(page);
  const [reading, setReading] = useState(0);
  const [intro] = useState(() => !opened && !location.hash && !matchMedia('(prefers-reduced-motion: reduce)').matches), [arrived, setArrived] = useState(!intro);
  useEffect(() => { opened = true; const late = setTimeout(() => setArrived(true), 7000); return () => clearTimeout(late); }, []); // never keep the words waiting
  const lessons = useMemo(() => LESSONS.map(l => learn(l)), []);
  const last = done.at(-1), best = done.length ? done.reduce((a, b) => right(b) > right(a) ? b : a) : null;

  const play = async (i: number) => {
    setPlaying(LESSONS[i].name); setRound(0);
    await hill.current?.play(lessons[i]);
    setDone(d => [...d, lessons[i]]); setPlaying(null);
  };
  const again = () => { hill.current?.clear(); setDone([]); document.getElementById('hill')!.scrollIntoView({ behavior: 'smooth' }); };

  return (
    <div className="landing" ref={page}>
      <Mist />
      <section className="hero" id="hill" data-waiting={!arrived || undefined}>
        <HillView hill={hill} panes={sizes} flow aside={0.19} room={0.62} intro={intro} onRound={setRound} onArrive={() => setArrived(true)} />
        <TopBar />
        <div className="hero-words" data-drift="-0.16">
          <h1><span>Watch a </span><span>computer </span><span>learn</span></h1>
          <p>It learns like someone walking down a hill in the dark: feel the slope, take a step, repeat. The beam of light marks the fewest mistakes.</p>
        </div>
        <div className="picker">
          <h2 id="how-big">How big should its steps be?</h2>
          <div className="sizes" ref={sizes} role="group" aria-labelledby="how-big">
            {LESSONS.map((l, i) => (
              <button key={l.name} type="button" disabled={!!playing || done.includes(lessons[i])} data-playing={playing === l.name || undefined} onClick={() => play(i)}>
                <Model kind="orb" color={l.color} className={`size-${i}`} />{l.name}
              </button>
            ))}
          </div>
          <p className="said" aria-live="polite">
            {playing ? <>{playing} steps. {round > 0 ? `Round ${round} of 40.` : 'Off it goes...'}</>
              : last ? <><b>{right(last)} of 200 right.</b> {LESSONS.find(l => l.name === last.name)!.said}</> : 'Start with Tiny, then try Big and Giant.'}
          </p>
        </div>
      </section>

      <section className="log-band">
        <div className="wide">
          <h2 data-drift="-0.04">Every try goes in the logbook</h2>
          <p className="big">Try five step sizes and you will soon forget which was best. So this project writes each one down for you.</p>
          <div className="logbook">
            <div>
              <table>
                <thead><tr><th>Step size</th><th>Right answers</th><th>Mistake score</th></tr></thead>
                <tbody>{LESSONS.map((_, i) => {
                  const t = done[i];
                  return <tr key={i} className={t && done.length > 1 && t === best ? 'best' : ''}>{t
                    ? <><td><i style={{ background: t.color }} />{t.name}</td><td>{right(t)} of 200</td><td>{t.mistakes.at(-1)!.toFixed(2)}</td></> : <><td /><td /><td /></>}</tr>;
                })}</tbody>
              </table>
              <p className="note">{!done.length ? 'Empty for now. Pick a step size on the island and it is written down here.'
                : done.length === 1 ? `${done[0].name} steps got ${right(done[0])} of 200 right. Is that good? Try another size so we can compare.`
                  : `${done.length} tries so far. ${best!.name} steps did best, with ${right(best!)} of 200 right.`}</p>
              {done.length > 0 && <button type="button" className="quiet" onClick={again}>Start over</button>}
            </div>
            <div className="board" data-drift="-0.07">
              <Model kind="orb" color={best?.color} />
              <p>{best ? 'Best so far' : 'No tries yet'}</p>
              {best && <><h3>{best.name}</h3><strong><CountUp key={best.name} to={right(best)} duration={0.9} trigger="load" /><span> of 200 right</span></strong></>}
              <p className="small">The 200 dots are an exam. The computer never practised on them, so the marks are fair.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="reader wide" id="graph">
        <div data-drift="0.05">
          <h2>How to read the graph</h2>
          <div className="points">{READ.map(([part, heading, text], i) => (
            <button key={part} type="button" aria-pressed={reading === i} onClick={() => setReading(i)}><b>{heading}</b><span>{text}</span></button>
          ))}</div>
        </div>
        <div data-drift="-0.05"><Chart metric="mistake score" show={READ[reading][0]} lines={lessons.map(t => ({ name: t.name, color: t.color, values: t.mistakes }))} /></div>
      </section>

      <section className="wide works">
        <h2>Use it for your own models</h2>
        <div>
          <article><div data-drift="-0.06"><Model kind="orb" color="#d28e05" /></div><h3>It watches</h3><p>Add these lines to your Python code. They write down the settings and the marks while your model practises.</p><pre tabIndex={0}><code>{CODE}</code></pre></article>
          <article><div data-drift="-0.06"><Model kind="core" count={6} gold /></div><h3>It remembers</h3><p>Send your tries to your account. They are saved in a database, so they are there tomorrow, on any computer.</p><pre tabIndex={0}><code>python3 -m mltrack push my-model --api SITE</code></pre></article>
          <article><div data-drift="-0.06"><Model kind="glass" /></div><h3>It explains</h3><p>Get the winner, the graphs and a document to hand in. Google's Gemini can explain it all in simple words, with your own free key.</p><a href="/report.html">See a sample report</a></article>
        </div>
      </section>

      <section className="join">
        <HillView drift flow aside={0.215} room={0.55} distance={16} lift={0.5} />
        <div>
          <h2>Keep your tries</h2>
          <p className="big">Make a free account. Train a model in your browser, save it, and compare it with the next one.</p>
          <Link className="button large" to={user ? '/app' : '/signup'}>{user ? 'Open dashboard' : 'Create an account'}</Link>
        </div>
      </section>
      <footer className="wide"><Link to="/docs">API documentation</Link><a href="/report.html">Sample report</a><a href="https://reactbits.dev">Some effects by React Bits</a></footer>
    </div>
  );
}
