// Calls this project's own API the way any other app would: with an API key.
const API = '/api/v1/';

async function callApi(route, data, key, geminiKey) {
  let response, answer;
  try {
    response = await fetch(API + route, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', ...(key && {Authorization: 'Bearer ' + key}),
        ...(geminiKey && {'X-Gemini-Key': geminiKey})},
      body: JSON.stringify(data),
    });
    answer = await response.json();
  } catch {
    throw new Error('The API did not answer. It works on the live site, or on your computer with python3 server.py.');
  }
  if (!response.ok) {
    const error = new Error(answer.error?.message ?? 'The request failed. Try again.');
    error.code = answer.error?.code;
    throw error;
  }
  return answer;
}

// Shows the simple Markdown Gemini writes. Text is never inserted as HTML.
function showMarkdown(box, text) {
  box.replaceChildren();
  let list = null;
  for (const line of text.split('\n').map(l => l.trim()).filter(Boolean)) {
    const heading = line.match(/^#+\s+(.*)/), item = line.match(/^(?:[-*]|\d+\.)\s+(.*)/);
    if (!item) list = null;
    else if (!list) box.append(list = document.createElement('ul'));
    const el = document.createElement(heading ? 'h3' : item ? 'li' : 'p');
    (heading ?? item ?? [0, line])[1].split(/(\*\*.+?\*\*)/).forEach(part => {
      if (/^\*\*.+\*\*$/.test(part)) el.append(Object.assign(document.createElement('b'), {textContent: part.slice(2, -2)}));
      else el.append(part.replaceAll('`', ''));
    });
    (item ? list : box).append(el);
  }
}

// Remembers the Gemini key only in this browser tab. Closing the tab forgets it.
function keepGeminiKey(input) {
  try {
    input.value = sessionStorage.getItem('gemini-key') ?? '';
    input.addEventListener('input', () => sessionStorage.setItem('gemini-key', input.value.trim()));
  } catch { /* private windows may block storage; typing the key still works */ }
}
