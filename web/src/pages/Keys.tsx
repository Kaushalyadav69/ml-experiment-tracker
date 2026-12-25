import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api, type Key } from '../api';
import HoldButton from '../reactbits/HoldButton';
import { CopyButton, Field, Problem, useAction, useTitle } from '../ui';
import { ago } from '../words';

const CAN: [string, string][] = [['save', 'Save tries to my account'], ['rank', 'Rank tries'], ['document', 'Write documents with Gemini']];

export default function Keys() {
  useTitle('API keys');
  const [list, setList] = useState<Key[]>(), [made, setMade] = useState<Key>(), { busy, error, run, submit } = useAction();
  const load = async () => setList((await api<{ keys: Key[] }>('GET', 'keys')).keys);
  useEffect(() => { run(load); }, []); // eslint-disable-line
  return (
    <>
      <div className="page-head"><div><h1>API keys</h1><p>A key lets your own code or another app use your account. <Link to="/docs">Read the API guide</Link></p></div></div>
      <Problem>{error}</Problem>
      <div className="keys">
        <form className="panel" onSubmit={submit(async (form, element) => { setMade(await api<Key>('POST', 'keys', { name: form.get('name'), scopes: form.getAll('scope') })); element.reset(); await load(); })}>
          <h2>Make a key</h2>
          <Field label="What is it for?" name="name" placeholder="My laptop" required maxLength={60} />
          <fieldset><legend>It may</legend>{CAN.map(([scope, text]) => <label key={scope} className="check"><input type="checkbox" name="scope" value={scope} defaultChecked />{text}</label>)}</fieldset>
          <button className="button" disabled={busy}>Make key</button>
        </form>
        <div>
          {made?.key && <section className="new-key" aria-live="polite"><h2>Copy your key now</h2><p>We only keep a scrambled copy, so we can't show it again.</p><code>{made.key}</code><div><CopyButton text={made.key}>Copy key</CopyButton><button type="button" className="quiet" onClick={() => setMade(undefined)}>I have saved it</button></div></section>}
          {!list ? !error && <p role="status">Loading...</p> : !list.length ? <p>You have no keys yet. Make one to send tries from Python.</p> : (
            <ul className="key-list">{list.map(k => (
              <li key={k.id}><div><h3>{k.name}</h3><p><code>{k.hint}</code></p><p className="small">{k.scopes.map(s => CAN.find(c => c[0] === s)?.[1]).join(', ')}. {k.last_used ? `Last used ${ago(k.last_used)}.` : 'Never used.'} Works until {new Date(k.expires * 1000).toLocaleDateString()}.</p></div>
                <HoldButton size="sm" holdTime={900} radius={99} backgroundColor="var(--raised)" textColor="var(--ink)" fillColor="#a5312c" glow={false} onHold={() => run(async () => { await api('DELETE', 'keys/' + k.id); await load(); })}>Hold to delete</HoldButton></li>))}</ul>)}
        </div>
      </div>
    </>
  );
}
