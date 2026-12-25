const el = id => document.getElementById(id);
const SAMPLE = {
  experiment: 'spam-filter',
  runs: [
    {name: 'small', params: {learning_rate: 0.01}, metrics: {loss: [0.7, 0.6, 0.5], accuracy: 0.81}},
    {name: 'medium', params: {learning_rate: 0.1}, metrics: {loss: [0.6, 0.4, 0.3], accuracy: 0.9}},
    {name: 'large', params: {learning_rate: 5}, metrics: {loss: [0.9, 1.4, 1.1], accuracy: 0.62}},
  ],
};
// One run per line keeps the sample short enough to read.
el('request').value = `{\n  "experiment": "${SAMPLE.experiment}",\n  "runs": [\n${SAMPLE.runs.map(r => '    ' + JSON.stringify(r)).join(',\n')}\n  ]\n}`;

const site = location.origin.startsWith('http') ? location.origin : 'https://YOUR-SITE';
const small = '{"experiment": "demo", "runs": [{"name": "a", "metrics": {"accuracy": 0.9}}]}';
el('curl').textContent = `curl ${site}/api/v1/rank \\\n  -H "Authorization: Bearer $MLTRACK_API_KEY" \\\n  -H "Content-Type: application/json" \\\n  -d '${small}'`;
el('python').textContent = `import json, os, urllib.request

runs = [{"name": "a", "params": {"lr": 0.1}, "metrics": {"accuracy": 0.9}}]
request = urllib.request.Request(
    "${site}/api/v1/document",
    json.dumps({"experiment": "demo", "runs": runs}).encode(),
    {"Authorization": "Bearer " + os.environ["MLTRACK_API_KEY"],
     "X-Gemini-Key": os.environ["GEMINI_API_KEY"],
     "Content-Type": "application/json"})
print(json.load(urllib.request.urlopen(request))["markdown"])`;
el('tool').textContent = `export MLTRACK_API_KEY=mlt_...\nexport GEMINI_API_KEY=...\npython3 -m mltrack document blue-or-orange --api ${site}`;

el('key-form').addEventListener('submit', async e => {
  e.preventDefault();
  const scopes = [...document.querySelectorAll('[name=scope]:checked')].map(b => b.value);
  if (!scopes.length) { el('key-message').textContent = 'Tick at least one thing this key may do.'; return; }
  el('key-message').textContent = 'Creating the key...';
  try {
    const made = await callApi('keys', {name: el('app').value, scopes});
    el('key').value = made.key;
    el('key-box').hidden = false;
    el('key-message').textContent = `Key created for ${made.owner}. The requests on this page now use it.`;
  } catch (error) { el('key-message').textContent = error.message; }
});
el('copy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(el('key').value); el('copy').textContent = 'Copied'; }
  catch { el('key').select(); el('copy').textContent = 'Press Ctrl+C to copy'; }
  setTimeout(() => { el('copy').textContent = 'Copy key'; }, 2000);
});

keepGeminiKey(el('gemini'));
const tries = [...document.querySelectorAll('[data-route]')];
for (const button of tries) button.addEventListener('click', async () => {
  const message = el('try-message');
  let data;
  if (!el('key').value) { message.textContent = 'Create a key first, in step 1.'; return; }
  try { data = JSON.parse(el('request').value); }
  catch { message.textContent = 'The text above is not valid JSON. Check for a missing comma or bracket.'; return; }
  const writing = button.dataset.route === 'document';
  if (writing && !el('gemini').value.trim()) { message.textContent = 'Paste your own Gemini key first. The link above gives you a free one.'; el('gemini').focus(); return; }
  message.textContent = writing ? 'Gemini is writing. This can take a few seconds...' : 'Ranking...';
  tries.forEach(b => { b.disabled = true; });
  try {
    const answer = await callApi(button.dataset.route, data, el('key').value, writing ? el('gemini').value.trim() : '');
    el('written').hidden = !writing;
    if (writing) showMarkdown(el('written'), answer.explanation);
    el('json').textContent = JSON.stringify(answer, null, 2);
    el('answer').hidden = false;
    message.textContent = 'Done. The answer is below.';
    el('answer').scrollIntoView({block: 'start'});
  } catch (error) { message.textContent = error.message; }
  tries.forEach(b => { b.disabled = false; });
});
