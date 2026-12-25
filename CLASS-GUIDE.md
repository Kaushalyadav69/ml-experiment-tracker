# Class guide: how to explain this project

## In one sentence

"It is a lab notebook that fills itself in: it records every machine learning training run and
writes the report for me."

## The problem

To train a good model you try many settings. After a few tries you forget which settings gave
which result, so you can't compare the tries or repeat the best one. Writing it down by hand is
slow and easy to get wrong.

## Tech stack

| What | Used for | Why this one |
| --- | --- | --- |
| React and TypeScript | The website's pages | React builds pages from small parts; TypeScript catches mistakes early |
| Three.js | The 3D island, smoke balls and objects | The usual library for 3D in a browser |
| GLSL shaders | Rock texture, fog, and the bending when a ball lands | Small programs that run on the graphics card |
| React Bits | Two small effects: hold to delete, and numbers that count up | Ready-made React parts |
| Python | The server, the ranking and the reports | The most common language for ML |
| PostgreSQL (Neon) | Accounts and saved tries, online | A real database that stays on when the website sleeps |
| SQLite | The same tables, on your own computer | One file, nothing to install |
| Gemini API | Explains the results in plain words | Free tier, called directly from Python |
| scrypt and SHA-256 | Scrambling passwords, sessions and API keys | Standard, and built into Python |
| Vercel | Runs the website and the API | Free for small sites, deploys from GitHub |
| `unittest` | 27 automatic tests | Comes with Python |

## How it works

```
training code  ->  store.py  ->  mltrack.db  ->  report.py  ->  report (.html and .md)
  (your ML)        (saves)       (SQLite)       (ranks, draws)
```

1. `mltrack.run(...)` starts a run and saves its settings.
2. `run.log(...)` saves the numbers after each round of training.
3. When training ends, the run is marked finished. If it crashed, it is marked failed.
4. The report code reads the database, ranks the runs and writes the page.

### And on the website

```
browser (React)  ->  api/index.py  ->  service.py  ->  accounts.py + db.py  ->  PostgreSQL
                                            |
                                            +->  gemini.py  ->  Google Gemini
```

The website's database has six tables: `users`, `sessions` (who is logged in), `experiments`, `runs`,
`api_keys` and `hits` (used to limit how often someone can call the API).

## The ML in the example

- **Task:** put a point into one of two groups. The data is made up by the program:
  400 points to train on and 200 to check with.
- **Model:** logistic regression. It draws a line between the groups and gives a probability.
- **Training:** gradient descent. Measure the error, move the line a little to reduce it, repeat 40 times.
- **What we compare:** four learning rates (0.01, 0.05, 0.2, 1.0).

| Word | Simple meaning |
| --- | --- |
| Learning rate | How big each correction step is |
| Epoch | One pass over all the training data |
| Loss | How wrong the model is; lower is better |
| Accuracy | The share of answers that are right; higher is better |
| Validation data | Points not used for training, for a fair check |
| Seed | Fixes the random numbers so the same result comes out again |

**Result:** learning rate 1.0 did best, with 91% accuracy on the validation data. With 0.01 the
steps were too small, so after 40 epochs its loss was still high.

## Demo on the website

1. Open the home page and press Tiny. The ball hardly moves down the hill.
2. Press Big. It reaches the beam of light quickly. Press Giant. It jumps over the valley and has to come back.
3. Scroll to "How to read the graph" and click through the four points.
4. Press Sign up and make an account. Press "Load an example".
5. Move the "Step size" slider, train the model and save the try. The table and graph update.
6. Paste your Gemini key and press "Explain my results". Then download the report.
7. Log out and in again. Everything is still there, because it is in the database.

## Demo on your computer

1. Run `python3 example.py`.
2. Open `reports/blue-or-orange.html`.
3. Point at the yellow words (the winner), then the ranked table.
4. Move the mouse over a loss chart: the blue line (tiny steps) falls slowly, the yellow one (big steps) quickly.
5. Open one run under "Run details" to show how it could be repeated.

Each time you run the example it adds 4 more runs. For a clean start, delete `mltrack.db` first.

## Demo of the API

1. Open "API keys", make a key and copy it. It is shown only once.
2. Open "API guide", paste the key and press "Rank these tries".
3. Make a second key without "Rank tries" and use it. It is refused (403).

## Points for the handwritten report

Write these in your own words. The format allows one sheet, both sides.

- **Abstract:** the problem (lost training notes) and what the app does about it.
- **Methodology:** record, store, rank, explain. Mention the database, the ranking rule and the example model.
- **API Discussion:** the four endpoints, how Gemini is called, how keys and scopes work, the error format.
- **Safety Utilised:** scrambled passwords, login cookies that JavaScript cannot read, API keys that expire and can be
  deleted, Gemini keys never saved, input checks, rate limits, and numbers calculated by code instead of the AI.
- **Conclusion and Future Scope:** what you learned, then ideas such as password reset by email and sharing an experiment.

## Questions the teacher may ask

**What does Gemini do?** It writes the explanation. Normal Python code does the ranking, tables and
charts, so the AI cannot change a number. The instructions tell it to use only the data it is given.

**How does the login work?** The password is scrambled with scrypt and only the scrambled version is saved. When
you log in, the server scrambles what you typed and compares. Then your browser gets a cookie with a long random
code, which works for 7 days.

**How do your API keys work?** A key is a long random code. The database keeps only its SHA-256 hash, plus what
the key may do and when it ends. If someone stole the database, they still could not use the keys.

**Can one user see another user's experiments?** No. Every database request also checks who owns the experiment.

**Where is the Gemini key?** Each visitor pastes their own. Their browser tab remembers it until the tab
closes, and the server uses it for one request without saving it. No key is written in the code.

**Why two databases?** Vercel does not keep files between visits, so a SQLite file would be lost there. Online we use
PostgreSQL. On a laptop, SQLite does the same job with nothing to install. The SQL is the same for both.

**Is a higher learning rate always better?** No. It was best among these four. Too high a rate can
jump past the answer: on the website, 20 scores lower than 1.

**Is 91% much better than 89.5%?** Not really. On 200 points it is a difference of 3 points. The
loss charts show the difference between the runs more clearly.

**How is it different from MLflow or Weights & Biases?** Those are big professional tools with many
more features. This does the core job in a small amount of code that is easy to read.

**What are its limits?** There is no "forgot password" email, the model in the browser is a small one, and an
experiment holds up to 50 tries.

**What could be added?** Password reset by email, sharing an experiment with a friend, and training on your own data.
