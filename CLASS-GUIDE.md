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
| Python 3 | All the main code | The most common language for ML |
| SQLite (`sqlite3`) | Saving runs in one file, `mltrack.db` | A real SQL database with no server; comes with Python |
| HTML and CSS | The report page and its design | Opens in any browser |
| SVG | The charts | Sharp at any size; drawn by our own code, no chart library |
| JavaScript | The website demo, values on hover, dark mode button | Runs in the browser |
| Markdown | The second copy of the report | Displays well on GitHub |
| Git (optional) | Noting which code version made a run | Helps to repeat a result |
| Gemini API | Explains the results in plain words | Free tier, called directly from Python |
| HMAC-SHA256 | Signs the API keys | Standard way to prove a key was not changed |
| Vercel | Runs the website and the API | Free for small sites, deploys from GitHub |
| `unittest` | 17 automatic tests | Comes with Python |

No outside libraries: everything in Python here is from its standard library.

## How it works

```
training code  ->  store.py  ->  mltrack.db  ->  report.py  ->  report (.html and .md)
  (your ML)        (saves)       (SQLite)       (ranks, draws)
```

1. `mltrack.run(...)` starts a run and saves its settings.
2. `run.log(...)` saves the numbers after each round of training.
3. When training ends, the run is marked finished. If it crashed, it is marked failed.
4. The report code reads the database, ranks the runs and writes the page.

The database has three tables: `runs`, `metrics` (the numbers) and `artifacts` (details of saved files).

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
2. Press Big. It reaches the flag quickly. The notebook marks it in yellow.
3. Press Giant. It jumps over the valley and has to come back, so bigger is not always better.
4. Scroll to "How to read the graph" and click through the four points.

The website demo is JavaScript and saves nothing. It copies the example's maths, so the scores match.

## Demo on your computer

1. Run `python3 example.py`.
2. Open `reports/blue-or-orange.html`.
3. Point at the yellow words (the winner), then the ranked table.
4. Move the mouse over a loss chart: the blue line (tiny steps) falls slowly, the yellow one (big steps) quickly.
5. Open one run under "Run details" to show how it could be repeated.

Each time you run the example it adds 4 more runs. For a clean start, delete `mltrack.db` first.

## Demo of the API

1. On the home page, try two step sizes, paste your Gemini key and press "Explain my results".
2. Open the API page, create a key and press "Rank these runs", then "Write documentation".
3. Create a second key with only "Rank runs" ticked and try "Write documentation". It is refused (403).

## Points for the handwritten report

Write these in your own words. The format allows one sheet, both sides.

- **Abstract:** the problem (lost training notes) and what the app does about it.
- **Methodology:** record, store, rank, explain. Mention SQLite, the ranking rule and the example model.
- **API Discussion:** the four endpoints, how Gemini is called, how keys and scopes work, the error format.
- **Safety Utilised:** visitors' Gemini keys never saved, signing secret never in GitHub, signed keys that expire, input checks, rate
  limits, AI text shown as plain text, and numbers calculated by code instead of the AI.
- **Conclusion and Future Scope:** what you learned, then ideas such as user accounts, saved history
  online and exact rate limits.

## Questions the teacher may ask

**What does Gemini do?** It writes the explanation. Normal Python code does the ranking, tables and
charts, so the AI cannot change a number. The instructions tell it to use only the data it is given.

**How do your API keys work?** A key contains an ID, the app's name, what it may do and an expiry date.
The server signs those details with a secret. If anyone edits the key, the signature stops matching.

**Why not store the keys in a database?** The signature already proves a key is real, so there is
nothing to look up. The cost is that revoking one means adding its ID to a list on the server.

**Where is the Gemini key?** Each visitor pastes their own. Their browser tab remembers it until the tab
closes, and the server uses it for one request without saving it. No key is written in the code.

**Why SQLite and not a text file?** It can search and sort with SQL, and a crash in the middle of
saving does not corrupt the earlier data.

**Is a higher learning rate always better?** No. It was best among these four. Too high a rate can
jump past the answer: on the website, 20 scores lower than 1.

**Is 91% much better than 89.5%?** Not really. On 200 points it is a difference of 3 points. The
loss charts show the difference between the runs more clearly.

**How is it different from MLflow or Weights & Biases?** Those are big professional tools with many
more features. This does the core job in a small amount of code that is easy to read.

**What are its limits?** It is made for one person on one computer, and the page does not update
live: you generate it again after new runs.

**What could be added?** Live updating, and comparing two chosen runs side by side.
