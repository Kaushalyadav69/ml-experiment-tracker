import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api, type Experiment, type NewRun } from '../api';
import Chart from '../Chart';
import { RUN_COLORS } from '../model';
import CountUp from '../reactbits/CountUp';
import HoldButton from '../reactbits/HoldButton';
import { Model } from '../three';
import { Field, Markdown, Problem, useAction, useGeminiKey, useTitle } from '../ui';
import { plain, score } from '../words';

const Trainer = lazy(() => import('./Trainer'));
const cell = (text: string) => text.replaceAll('|', '\\|').replaceAll('\n', ' ');

/** The finished document, as Markdown. The table comes from the saved numbers, never from the AI. */
function toMarkdown(e: Experiment) {
  const rows = e.result?.ranking ?? [], params = [...new Set(rows.flatMap(r => Object.keys(r.params)))];
  const line = (cells: string[]) => `| ${cells.map(cell).join(' | ')} |`;
  return [`# ${e.name}`, e.result?.best && `Best try: **${e.result.best}**, ranked by ${plain(e.result.metric).toLowerCase()}.`,
    e.explanation && !e.explanation_old && `${e.explanation}\n\n*Explanation written by ${e.explained_by}. The table below was calculated by code.*`, '## Results',
    [line(['Rank', 'Try', ...params.map(plain), ...e.metrics.map(plain)]), line(Array(2 + params.length + e.metrics.length).fill('---')),
      ...rows.map(r => line([String(r.rank ?? '-'), r.name, ...params.map(p => String(r.params[p] ?? '-')), ...e.metrics.map(m => score(m, r.final[m]))]))].join('\n'),
  ].filter(Boolean).join('\n\n') + '\n';
}

function AddByHand({ add, busy }: { add: (run: NewRun) => Promise<void>; busy: boolean }) {
  const [wrong, setWrong] = useState('');
  return (
    <form className="by-hand" onSubmit={async e => {
      e.preventDefault();
      const element = e.currentTarget, form = new FormData(element), get = (n: string) => String(form.get(n)).trim();
      const values = get('values').replace(/,\s*$/, '').split(/[\s,]+/).map(Number);
      if (values.some(v => !Number.isFinite(v))) return setWrong('Scores must be numbers, separated by commas.');
      setWrong('');
      const setting = get('setting-value');
      await add({ name: get('name'), params: get('setting') ? { [get('setting')]: setting !== '' && Number.isFinite(Number(setting)) ? Number(setting) : setting } : {}, metrics: { [get('metric')]: values } });
      element.reset();
    }}>
      <Field label="Name of this try" name="name" required maxLength={80} />
      <div className="two"><Field label="Setting you changed" name="setting" placeholder="learning_rate" maxLength={60} /><Field label="Its value" name="setting-value" placeholder="0.1" maxLength={200} /></div>
      <div className="two"><Field label="What you measured" name="metric" placeholder="accuracy" required maxLength={60} /><Field label="Score after each round" name="values" placeholder="0.6, 0.72, 0.8" required /></div>
      <Problem>{wrong}</Problem>
      <button className="button" disabled={busy}>Save this try</button>
    </form>
  );
}

export default function ExperimentPage() {
  const { id } = useParams(), go = useNavigate();
  const [e, setE] = useState<Experiment>(), [failed, setFailed] = useState(''), [way, setWay] = useState<'train' | 'hand'>('train');
  const { busy, error, run } = useAction(), explain = useAction(), [key, setKey] = useGeminiKey();
  useTitle(e?.name ?? 'Experiment');
  const path = 'experiments/' + id;
  useEffect(() => { let on = true; api<Experiment>('GET', path).then(r => on && setE(r), x => on && setFailed(x.message)); return () => { on = false; }; }, [path]);
  if (failed) return <><Problem>{failed}</Problem><Link to="/app">Back to your experiments</Link></>;
  if (!e) return <p role="status">Loading...</p>;

  const change = (method: string, route: string, data?: unknown) => run(async () => setE(await api<Experiment>(method, path + route, data)));
  const add = (r: NewRun) => change('POST', '/runs', { runs: [r] });
  const { result } = e, top = result?.best ? result.ranking[0] : null;
  const ranked = result?.ranking.map(r => r.name) ?? [], colors = new Map(e.runs.map((r, i) => [r.id, RUN_COLORS[i]]));
  // The graph has eight clearly different colours, so it shows the first eight tries.
  const lines = result ? e.runs.slice(0, 8).filter(r => r.metrics[result.metric]?.length > 1).map(r => ({ name: r.name, color: colors.get(r.id)!, values: r.metrics[result.metric] })) : [];
  const params = [...new Set(e.runs.flatMap(r => Object.keys(r.params)))].slice(0, 4);
  // Match each row to its run. Names can repeat, so use each run once.
  const left = [...e.runs], rows = (result?.ranking ?? []).map(r => ({ ...r, run: left.splice(left.findIndex(x => x.name === r.name && JSON.stringify(x.params) === JSON.stringify(r.params)
    && Object.entries(r.final).every(([k, v]) => x.metrics[k]?.at(-1) === v)), 1)[0] }));
  const value = top?.final[result!.metric], percent = value !== undefined && /accuracy/i.test(result!.metric) && value >= 0 && value <= 1;

  return (
    <>
      <p className="back"><Link to="/app">All experiments</Link></p>
      <div className="page-head">
        <h1>{e.name}</h1>
        <div className="actions">
          {top && <button type="button" className="button second" onClick={() => {
            const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([toMarkdown(e)], { type: 'text/markdown' }));
            a.download = (e.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'experiment') + '.md'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
          }}>Download report</button>}
          <HoldButton size="sm" holdTime={1100} radius={99} backgroundColor="var(--raised)" textColor="var(--ink)" fillColor="#a5312c" glow={false} onHold={() => run(async () => { await api('DELETE', path); go('/app'); })}>Hold to delete</HoldButton>
        </div>
      </div>
      <Problem>{error}</Problem>

      {top && (
        <section className="result">
          <div className="score">
            <Model kind="orb" color={colors.get(rows[0]?.run?.id)} /><p>Best try</p><h2>{top.name}</h2>
            <strong><CountUp key={`${result!.metric}${value}`} to={percent ? value! * 100 : value!} decimals={percent ? 1 : 3} suffix={percent ? '%' : ''} duration={0.9} trigger="load" /></strong>
            <p>{plain(result!.metric)}. {result!.goal === 'max' ? 'Higher' : 'Lower'} is better.</p>
            {e.metrics.length > 1 && <label className="field"><span>Choose the winner by</span><select value={result!.metric} disabled={busy} onChange={x => change('PATCH', '', { metric: x.target.value })}>{e.metrics.map(m => <option key={m} value={m}>{plain(m)}</option>)}</select></label>}
          </div>
          {lines.length ? <div><Chart metric={result!.metric} lines={lines} />{e.runs.length > 8 && <p className="small">The graph shows the first 8 tries. The table has all of them.</p>}</div>
            : <p className="small">A graph appears when a try has more than one score.</p>}
        </section>
      )}
      {rows.length > 0 && (
        <div className="scroll" tabIndex={0}><table className="ranking">
          <thead><tr><th>Rank</th><th>Try</th>{params.map(p => <th key={p}>{plain(p)}</th>)}{e.metrics.map(m => <th key={m}>{plain(m)}</th>)}<th><span className="hidden">Delete</span></th></tr></thead>
          <tbody>{rows.map((r, i) => (
            <tr key={r.run?.id ?? i} className={i === 0 && r.rank ? 'best' : ''}>
              <td>{r.rank ?? '-'}</td><td><i style={{ background: colors.get(r.run?.id) ?? 'var(--muted)' }} />{r.name}</td>
              {params.map(p => <td key={p}>{String(r.params[p] ?? '-')}</td>)}{e.metrics.map(m => <td key={m}>{score(m, r.final[m])}</td>)}
              <td>{r.run && <button type="button" className="quiet" disabled={busy} aria-label={`Delete ${r.name}`} onClick={() => change('DELETE', '/runs/' + r.run.id)}>Delete</button>}</td>
            </tr>))}</tbody>
        </table></div>
      )}

      <section className="add">
        <div className="add-head"><h2>{ranked.length ? 'Add another try' : 'Make your first try'}</h2>
          <div className="switch" role="group" aria-label="How to add a try"><button type="button" aria-pressed={way === 'train'} onClick={() => setWay('train')}>Train here</button><button type="button" aria-pressed={way === 'hand'} onClick={() => setWay('hand')}>Type it in</button></div></div>
        {way === 'train' ? <Suspense fallback={<p role="status">Loading the hill...</p>}><Trainer save={add} busy={busy} /></Suspense> : <AddByHand add={add} busy={busy} />}
      </section>

      {top && (
        <section className="explain">
          <div><h2>Explain it simply</h2><p>Google's Gemini reads this experiment and explains it in simple words. You use your own free key.</p></div>
          <form onSubmit={explain.submit(async () => setE(await api<Experiment>('POST', path + '/explain', {}, key.trim())))}>
            <label className="field"><span>Your Gemini key</span><input type="password" value={key} onChange={x => setKey(x.target.value)} required autoComplete="off" spellCheck={false} />
              <small><a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">Get a free key from Google</a>. We use it for this request and never save it.</small></label>
            <Problem>{explain.error}</Problem>
            <button className="button" disabled={explain.busy}>{explain.busy ? 'Gemini is writing...' : e.explanation ? 'Explain again' : 'Explain my results'}</button>
          </form>
          {e.explanation && <article>{e.explanation_old && <p className="old">You changed the tries after this was written. Press "Explain again" to update it.</p>}<Markdown text={e.explanation} />
            <p className="small">Written by {e.explained_by}. AI can make mistakes, so check it against the table.</p></article>}
        </section>
      )}
    </>
  );
}
