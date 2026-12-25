import { useEffect, useRef, useState, type RefObject } from 'react';
import { learn, LESSONS } from '../model';
import { Hill, type HillOptions } from './hill';

/** The 3D island. The page tells it what to play through "hill". With "drift" it plays by itself. */
export default function HillView({ hill, panes, aside, distance, lift, drift, intro, flow, room, onRound, onArrive }: {
  hill?: RefObject<Hill | null>; panes?: RefObject<HTMLElement | null>; onRound?: (round: number) => void; onArrive?: () => void;
} & HillOptions) {
  const canvas = useRef<HTMLCanvasElement>(null), start = useRef<HTMLSpanElement>(null), goal = useRef<HTMLSpanElement>(null);
  const round = useRef(onRound);
  round.current = onRound;
  const arrive = useRef(onArrive);
  arrive.current = onArrive;
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    let made: Hill, on = true;
    try {
      made = new Hill(canvas.current!, { aside, distance, lift, drift, intro, flow, room });
    } catch {
      arrive.current?.();
      setBroken(true); // no WebGL: the page still works, only the picture is missing
      return;
    }
    made.onLabels = places => {
      if (!start.current || !goal.current) return;
      start.current.style.transform = `translate(${places.start[0]}px, ${places.start[1]}px) translate(-100%, -100%)`;
      goal.current.style.transform = `translate(${places.goal[0]}px, ${places.goal[1]}px) translate(0, -100%)`;
    };
    made.onArrive = () => arrive.current?.();
    made.onRound = n => round.current?.(n);
    if (panes?.current) { made.panes = [...panes.current.querySelectorAll('button')]; panes.current.dataset.glass = ''; }
    if (hill) hill.current = made;
    if (drift) (async () => {
      const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
      await wait(2600);
      for (let i = 0; on; i++) {
        await made.play(learn(LESSONS[[4, 3, 1, 2][i % 4]]));
        await wait(1800);
        if (on && i % 4 === 3) made.clear();
      }
    })();
    return () => { on = false; if (hill) hill.current = null; if (panes?.current) delete panes.current.dataset.glass; made.destroy(); };
  }, [hill, panes, aside, distance, lift, drift, intro, flow, room]);
  if (broken) return <div className="hill"><p className="no-webgl">{!drift && 'This browser cannot draw the 3D hill. Everything else works.'}</p></div>;
  return (
    <div className="hill">
      <canvas ref={canvas} {...(drift ? { 'aria-hidden': true } : { role: 'img', 'aria-label': 'A 3D island. Height shows how many mistakes the model makes. Balls hop from the start towards the beam of light at the lowest point.' })} />
      {!drift && <><span className="pin" ref={start}><b>Start</b></span><span className="pin" ref={goal}><b>Fewest mistakes</b></span></>}
    </div>
  );
}
