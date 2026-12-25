import { useState } from 'react';
import { Link } from 'react-router';
import { CopyButton, Problem, TopBar, useAction, useTitle } from '../ui';

const SAMPLE = JSON.stringify({ experiment: 'spam-filter', runs: [
  { name: 'small', params: { learning_rate: 0.01 }, metrics: { loss: [0.7, 0.6, 0.5], accuracy: 0.81 } },
  { name: 'medium', params: { learning_rate: 0.1 }, metrics: { loss: [0.6, 0.4, 0.3], accuracy: 0.9 } }] }, null, 2);
const ROUTES = [['POST /api/v1/runs', 'Saves tries to your account. Makes the experiment if it is new.', 'save'], ['POST /api/v1/rank', 'Ranks tries and says which is best. Nothing is saved.', 'rank'],
  ['POST /api/v1/document', 'Ranks tries, and Gemini explains them. Also send your own key as X-Gemini-Key.', 'document'], ['GET /api/v1/health', 'Says if the server and database work.', 'none']];
const ERRORS = [['400', 'The JSON is broken, or the Gemini key is missing or wrong.'], ['401', 'The API key is wrong, expired or deleted.'], ['403', 'The key is not allowed to do this.'], ['409', 'The experiment is full (50 tries).'],
  ['413', 'The request is bigger than 200 KB.'], ['422', 'Something in the data is not right. The message says what.'], ['429', 'Too many requests. Wait a little.'], ['503', 'Gemini or the database is not available.']];

export default function Docs() {
  useTitle('API guide');
  const [body, setBody] = useState(SAMPLE), [key, setKey] = useState(''), [answer, setAnswer] = useState(''), { busy, error, submit } = useAction();
  const curl = `curl ${location.origin}/api/v1/rank \\\n  -H "Authorization: Bearer mlt_YOUR_KEY" \\\n  -H "Content-Type: application/json" \\\n  -d '{"experiment":"demo","runs":[{"name":"a","metrics":{"accuracy":0.9}}]}'`;
  return (
    <><TopBar /><main className="docs wide">
      <h1>API guide</h1>
      <p className="big">Other apps can send their training tries here. The API ranks them, saves them, or has Gemini write a document. It answers in JSON.</p>
      <ol className="recipe"><li><Link to="/app/keys">Make an API key</Link> in your account.</li><li>Send it with every request: <code>Authorization: Bearer mlt_...</code></li><li>Put your tries in the body, as in the example below.</li></ol>
      <h2>What you can ask for</h2>
      <div className="scroll" tabIndex={0}><table><thead><tr><th>Address</th><th>What it does</th><th>Key permission</th></tr></thead><tbody>{ROUTES.map(r => <tr key={r[0]}><td><code>{r[0]}</code></td><td>{r[1]}</td><td>{r[2]}</td></tr>)}</tbody></table></div>
      <h2>Try it</h2>
      <form className="try" onSubmit={submit(async () => {
        const reply = await fetch('/api/v1/rank', { method: 'POST', headers: { Authorization: 'Bearer ' + key.trim(), 'Content-Type': 'application/json' }, body });
        setAnswer(`${reply.status}\n${JSON.stringify(await reply.json(), null, 2)}`);
      })}>
        <div><label className="field"><span>Your API key</span><input value={key} onChange={e => setKey(e.target.value)} type="password" autoComplete="off" required /></label>
          <label className="field"><span>Tries to rank</span><textarea value={body} onChange={e => setBody(e.target.value)} rows={13} spellCheck={false} /></label><Problem>{error}</Problem><button className="button" disabled={busy}>Rank these tries</button></div>
        <pre tabIndex={0} aria-live="polite"><code>{answer || 'The answer appears here.'}</code></pre>
      </form>
      <h2>From the command line</h2><pre tabIndex={0}><code>{curl}</code></pre><CopyButton text={curl} />
      <h2>From Python, with this project</h2><pre tabIndex={0}><code>{`export MLTRACK_API_KEY=mlt_...\npython3 -m mltrack push blue-or-orange --api ${location.origin}`}</code></pre>
      <h2>Limits and errors</h2>
      <p>Up to 50 tries in one request, with 30 settings and 30 scores each, and 1,000 rounds per score. You can rank 60 times a minute, save 60 times and write 6 documents.</p>
      <p>Every error looks like <code>{'{"error": {"code": "...", "message": "..."}}'}</code></p>
      <div className="scroll" tabIndex={0}><table><tbody>{ERRORS.map(r => <tr key={r[0]}><td><code>{r[0]}</code></td><td>{r[1]}</td></tr>)}</tbody></table></div>
    </main></>
  );
}
