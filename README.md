# ML Experiment Tracker and Documentation Generator

Log training runs with a few lines of Python, then generate a document that explains them:
which run was best, which settings differed, the training curves, and how to reproduce each run.

The Python part needs Python 3.11 or newer and nothing else. Your runs stay on your computer unless you send them to the website.

## Try it

```bash
python3 example.py
```

Then open `reports/blue-or-orange.html`.

## Use it in your own training code

```python
import mltrack

with mltrack.run("churn-model", name="baseline", params={"lr": 0.01, "epochs": 20}) as run:
    for epoch in range(1, 21):
        ...  # train
        run.log(epoch, train_loss=loss, val_accuracy=acc)
    run.artifact("model.pkl")  # optional: records the file's size and SHA-256
```

To import it from another folder, run `pip install -e .` here inside your virtual environment.

## Commands

```bash
python3 -m mltrack list                    # every run
python3 -m mltrack report                  # document every experiment
python3 -m mltrack report churn-model --metric val_loss --goal min
```

Each report is written twice: `.html` (with charts) and `.md` (for GitHub, no charts).

## The website

People can sign up, train a small model in the browser, save each try and see which one was best.
Gemini can explain the results. The website has two parts:

- `web/`: the pages, made with React, TypeScript and Three.js (for the 3D hill). Two small effects are from React Bits.
- `api/` and `mltrack/`: the server, in Python. It saves accounts and tries in a database.

Run it on your computer. You need Node.js 22 or newer as well as Python:

```bash
npm ci --prefix web && npm run build --prefix web    # needed once, and after changing web/
python3 server.py                                    # open http://localhost:8000
```

On your computer, the website saves everything in a file called `site.db`. Online it uses PostgreSQL.

## Put it online with Vercel

1. On [vercel.com/new](https://vercel.com/new), import this GitHub repository. Leave every setting as it is and press **Deploy**.
2. In the new project, open **Storage**, choose **Neon (Postgres)**, and connect it to the project. The free plan is enough.
   This adds the `DATABASE_URL` setting for you.
3. Open **Deployments** and redeploy once, so the website can see the database. Now sign-up works.

There is no Gemini key to add. Each visitor pastes their own, and the server never saves it.

## The API

Other apps can use the website too. Make a key under **API keys** in your account. The full guide is at `/docs`.

| Endpoint | What it does | Key permission |
| --- | --- | --- |
| `GET /api/v1/health` | Says whether the server and database work | None |
| `POST /api/v1/runs` | Saves tries to your account | `save` |
| `POST /api/v1/rank` | Ranks tries without saving them | `rank` |
| `POST /api/v1/document` | Ranks tries and has Gemini explain them | `document` |

Send runs you recorded with Python to your account:

```bash
export MLTRACK_API_KEY=mlt_...
python3 -m mltrack push blue-or-orange --api https://YOUR-SITE.vercel.app
```

## Learn more

For a simple explanation of the project and its tech stack, see `CLASS-GUIDE.md`.

## Good to know

- Runs from your Python code are saved in `mltrack.db` in the folder you run from. Use `--db` or `MLTRACK_DB` to change it.
- Runs are ranked by the final value of one metric. Without `--metric`, it picks a validation or
  test score if there is one. Names containing words such as `loss` or `error` count as lower-is-better.
- Each run also saves its command, Python version, system and git commit. Don't pass
  passwords or keys on the command line or as parameters: they would appear in the report.
- If training crashes, the run is marked failed with its error, and it is never ranked as best.

- The website has no "forgot password" email yet, and it does not check that an email address is real.

## Tests

```bash
python3 -m unittest discover tests
```
