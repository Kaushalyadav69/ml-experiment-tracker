import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api, type Listed } from '../api';
import { learn, LESSONS } from '../model';
import { Model } from '../three';
import { Problem, useAction, useSession, useTitle } from '../ui';
import { ago, plain, score } from '../words';

const example = () => ({
  name: 'Blue or orange',
  runs: LESSONS.slice(0, 4).map(l => learn(l)).map(t => ({
    name: `${t.name} steps`, params: { learning_rate: t.rate, epochs: 40 }, metrics: { val_loss: t.mistakes, val_accuracy: t.right },
  })),
});

export default function Dashboard() {
  useTitle('Experiments');
  const go = useNavigate(), { user } = useSession(), { busy, error, run, submit } = useAction();
  const [list, setList] = useState<Listed[]>(), [failed, setFailed] = useState('');
  useEffect(() => { api<{ experiments: Listed[] }>('GET', 'experiments').then(r => setList(r.experiments), e => setFailed(e.message)); }, []);
  const make = async (data: unknown) => { const { id } = await api<{ id: string }>('POST', 'experiments', data); go('experiments/' + id); };
  const runs = list?.reduce((n, e) => n + e.summary.runs, 0) ?? 0;
  if (failed) return <Problem>{failed}</Problem>;
  return (
    <>
      <div className="page-head">
        <div><h1>{list && !list.length ? `Hello, ${user?.name.split(' ')[0]}` : 'Experiments'}</h1>
          {!!list?.length && <p>{list.length} experiment{list.length > 1 && 's'}, {runs} saved {runs === 1 ? 'try' : 'tries'}</p>}</div>
        <form className="inline" onSubmit={submit(form => make({ name: form.get('name') }))}>
          <input name="name" aria-label="Name of the new experiment" placeholder="Name a new experiment" required maxLength={80} /><button className="button" disabled={busy}>Create</button>
        </form>
      </div>
      <Problem>{error}</Problem>
      {!list ? <p role="status">Loading your experiments...</p> : !list.length ? (
        <section className="empty">
          <Model kind="core" count={6} gold />
          <h2>Your logbook is empty</h2>
          <p>An experiment is one question, such as "which step size is best?". Each try you make is saved inside it.</p>
          <button type="button" className="button large" disabled={busy} onClick={() => run(() => make(example()))}>Load an example</button>
          <p>Or name your own experiment above and train a model in it.</p>
        </section>
      ) : (
        <ul className="experiments">{list.map(({ id, name, summary: s, updated }) => (
          <li key={id}><Link to={'experiments/' + id}>
            <Model kind="core" count={s.runs || 1} gold={!!s.best} />
            <h2>{name}</h2>
            {s.best ? <p className="winner"><strong>{score(s.metric!, s.value)}</strong><span>{plain(s.metric!)}<br />Best: {s.best}</span></p> : <p className="winner none">No tries yet. Open it to train one.</p>}
            <p className="meta"><span>{s.runs} {s.runs === 1 ? 'try' : 'tries'}</span><span>Changed {ago(updated)}</span></p>
          </Link></li>
        ))}</ul>
      )}
    </>
  );
}
