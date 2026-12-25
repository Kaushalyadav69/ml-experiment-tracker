# ML Experiment Tracker and Documentation Generator

Log training runs with a few lines of Python, then generate a document that explains them:
which run was best, which settings differed, the training curves, and how to reproduce each run.

Needs Python 3.11 or newer and nothing else. Your runs stay on your computer unless you use the web API.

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

## The web API and Gemini

The website has an API that other apps can use. It ranks runs, and Gemini writes the explanation.
The full documentation, with a page to create keys and try requests, is at `/api.html` on the site.

| Endpoint | What it does | Key needed |
| --- | --- | --- |
| `GET /api/v1/health` | Says whether the service is set up | No |
| `POST /api/v1/keys` | Creates an API key | No |
| `POST /api/v1/rank` | Ranks your runs | `rank` scope |
| `POST /api/v1/document` | Ranks your runs and has Gemini explain them | `document` scope |

Run the site and API on your computer:

```bash
python3 server.py         # open http://localhost:8000
```

Have Gemini explain runs you recorded yourself:

```bash
export MLTRACK_API_KEY=mlt_...      # made on the /api.html page
export GEMINI_API_KEY=...           # your own key, free at aistudio.google.com/apikey
python3 -m mltrack document blue-or-orange --api https://YOUR-SITE.vercel.app
```

Everyone uses their own Gemini key. It is sent with that one request in the `X-Gemini-Key` header and is
never saved on the server. The project's own API keys are signed with HMAC-SHA256 and last up to 30 days.
Vercel makes a new signing secret on every deployment, so keys made before it stop working. To keep them
working, set `API_KEY_SECRET` (see `.env.example`). Rate limits are counted per server instance, so they
are approximate.

## Put it online with Vercel

The website is the `public/` folder: `index.html` explains the project and `report.html` is a sample report.
`vercel.json` already has the settings, and the design is based on `DESIGN.md`.

1. On [vercel.com/new](https://vercel.com/new), import this GitHub repository.
2. Leave every setting as it is and press **Deploy**. There are no keys or secrets to add.

To publish a newer report, run this, then commit and push `public/report.html`:

```bash
python3 -m mltrack report blue-or-orange --site public
```

The published page is open to anyone with the link, and it includes each run's settings and command.

## Learn more

For a simple explanation of the project and its tech stack, see `CLASS-GUIDE.md`.

## Good to know

- Runs are saved in `mltrack.db` in the folder you run from. Use `--db` or `MLTRACK_DB` to change it.
- Runs are ranked by the final value of one metric. Without `--metric`, it picks a validation or
  test score if there is one. Names containing words such as `loss` or `error` count as lower-is-better.
- Each run also saves its command, Python version, system and git commit. Don't pass
  passwords or keys on the command line or as parameters: they would appear in the report.
- If training crashes, the run is marked failed with its error, and it is never ranked as best.

## Tests

```bash
python3 -m unittest discover tests
```
