import { useState } from 'react';
import { plain, score } from './words';

export interface Line { name: string; color: string; values: number[] }
const W = 640, H = 330, LEFT = 58, RIGHT = 118, TOP = 26, BOTTOM = 40;

/** One line per run. Move over it to read the exact values. "show" fades everything except one part. */
export default function Chart({ metric, lines, show }: { metric: string; lines: Line[]; show?: string }) {
  const [round, setRound] = useState<number | null>(null);
  const all = lines.flatMap(l => l.values), steps = Math.max(2, ...lines.map(l => l.values.length));
  let low = Math.min(...all), high = Math.max(...all);
  if (!all.length) [low, high] = [0, 1];
  if (low === high) [low, high] = [low - Math.abs(low || 1) * 0.1, high + Math.abs(high || 1) * 0.1];
  const x = (i: number) => LEFT + i / (steps - 1) * (W - LEFT - RIGHT), y = (v: number) => H - BOTTOM - (v - low) / (high - low) * (H - TOP - BOTTOM);
  // names sit at the end of each line, pushed apart so they never overlap
  const ends = lines.filter(l => l.values.length).map(l => ({ ...l, y: y(l.values.at(-1)!), at: 0 })).sort((a, b) => a.y - b.y);
  ends.forEach((e, i) => { e.at = i ? Math.max(e.y, ends[i - 1].at + 19) : e.y; });
  const over = Math.max(0, (ends.at(-1)?.at ?? 0) - (H - BOTTOM));
  const lowerIsBetter = /loss|error|mistake|mae|mse|rmse/i.test(metric);
  return (
    <figure className="chart" data-show={show}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${plain(metric)} for ${lines.map(l => l.name).join(', ')}, from the start to the end of practice`}
        onPointerLeave={() => setRound(null)}
        onPointerMove={e => {
          const box = e.currentTarget.getBoundingClientRect(), at = (e.clientX - box.left) / box.width * W;
          setRound(Math.max(0, Math.min(steps - 1, Math.round((at - LEFT) / (W - LEFT - RIGHT) * (steps - 1)))));
        }}>
        <g className="up">
          {[low, (low + high) / 2, high].map(v => <g key={v}><path className="grid" d={`M${LEFT} ${y(v)}H${W - RIGHT}`} /><text x={LEFT - 10} y={y(v) + 5} textAnchor="end">{score(metric, v)}</text></g>)}
          <text className="axis" x={LEFT} y={12}>{plain(metric)}{lowerIsBetter ? ' (lower is better)' : ' (higher is better)'}</text>
        </g>
        <g className="across"><text x={LEFT} y={H - 12}>start of practice</text><text x={W - RIGHT} y={H - 12} textAnchor="end">end of practice</text></g>
        {round !== null && all.length > 0 && <path className="cross" d={`M${x(round)} ${TOP}V${H - BOTTOM}`} />}
        {ends.map(l => (
          <g key={l.name} className="line" data-name={l.name}>
            <polyline points={l.values.map((v, i) => `${x(i)},${y(v)}`).join(' ')} stroke={l.color} />
            <path className="lead" d={`M${x(l.values.length - 1) + 6} ${l.y}L${W - RIGHT + 16} ${l.at - over}`} />
            <circle cx={x(l.values.length - 1)} cy={l.y} r="4" fill={l.color} />
            <text className="name" x={W - RIGHT + 20} y={l.at - over + 5}>{l.name.length > 12 ? l.name.slice(0, 11) + '…' : l.name}</text>
          </g>
        ))}
      </svg>
      {round !== null && all.length > 0 && (
        <figcaption className="tip" style={{ left: `${x(round) / W * 100}%`, translate: round > steps / 2 ? 'calc(-100% - 12px)' : '12px' }}>
          <b>Round {round + 1}</b>
          {lines.map(l => l.values[round] !== undefined && <span key={l.name}><i style={{ background: l.color }} />{l.name}<strong>{score(metric, l.values[round])}</strong></span>)}
        </figcaption>
      )}
    </figure>
  );
}
