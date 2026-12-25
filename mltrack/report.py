"""Turns an experiment's runs into a Markdown and an HTML document."""
import json
import math
import re
from datetime import datetime
from html import escape
from pathlib import Path

LOWER_IS_BETTER = {"loss", "error", "err", "mse", "rmse", "mae", "mape", "perplexity",
                   "nll", "wer", "cer", "fid", "latency", "time"}
MAX_LINES = 8  # the chart palette has eight distinct colours

GUIDE = [
    "A run is one try at teaching the model, with one choice of settings.",
    "Each coloured line is one run. Read it from left to right, from the start of practice to the end.",
    "Mistake score (called \"loss\" in textbooks) says how wrong the model is. Down is good.",
    "Right answers (called \"accuracy\") is like marks in a test. Up is good.",
    "Step size (called \"learning rate\") is how much the model changes after each mistake.",
    "\"New data\" means questions the model never practised on, so the test is fair.",
    "Open a run under \"Run details\" to see the command and settings needed to repeat it.",
]


# ---------- analysis ----------

def goal_for(metric):
    return "min" if LOWER_IS_BETTER & set(re.split(r"[^a-z]+", metric.lower())) else "max"


def final(run, metric):
    points = run["metrics"].get(metric)
    return points[-1][1] if points else None


def metric_names(runs):
    return list(dict.fromkeys(k for r in runs for k in r["metrics"]))


def pick_metric(runs):
    names = metric_names(runs)
    scores = [n for n in names if goal_for(n) == "max"]
    pool = scores or names
    held_out = [n for n in pool if re.match(r"(val|valid|test|eval)", n.lower())]
    return (held_out or pool or [None])[0]


def rank(runs, metric, goal):
    """Finished runs with a usable final value, best first."""
    ok = [r for r in runs if r["status"] == "finished"
          and final(r, metric) is not None and math.isfinite(final(r, metric))]
    return sorted(ok, key=lambda r: final(r, metric), reverse=goal == "max")


# ---------- formatting ----------

PLAIN = {"train_loss": "Mistake score while practising", "val_loss": "Mistake score on new data",
         "test_loss": "Mistake score on new data", "loss": "Mistake score",
         "accuracy": "Right answers", "train_accuracy": "Right answers while practising",
         "val_accuracy": "Right answers on new data", "test_accuracy": "Right answers on new data",
         "learning_rate": "Step size (learning rate)", "lr": "Step size (learning rate)",
         "epochs": "Rounds of practice (epochs)", "seed": "Random seed", "model": "Model"}


def plain(name):
    """A name a beginner can read: val_loss becomes 'Mistake score on new data'."""
    return PLAIN.get(name.lower(), name.replace("_", " "))


def score(metric, v):
    """Accuracy between 0 and 1 is easier to read as a percentage."""
    if v is not None and "accuracy" in metric.lower() and 0 <= v <= 1:
        return f"{v * 100:.4g}%"
    return num(v)


def caption(metric, series):
    """One or two sentences that say what a chart shows, worked out from its numbers."""
    better = goal_for(metric)
    text = ("Lower is better: a line going down means fewer mistakes."
            if better == "min" else "Higher is better: a line going up means the model is improving.")
    if len(series) > 1:
        ends = sorted(series, key=lambda s: s["points"][-1][1], reverse=better == "max")
        best, worst = ends[0], ends[-1]
        if best["points"][-1][1] != worst["points"][-1][1]:
            text += (f" {best['name']} finished best at {score(metric, best['points'][-1][1])}, and "
                     f"the weakest result was {score(metric, worst['points'][-1][1])}.")
    return text


def num(v):
    if v is None:
        return "-"
    return f"{v:.4g}" if isinstance(v, float) else str(v)


def when(ts):
    return datetime.fromtimestamp(ts).strftime("%Y-%m-%d %H:%M")


def duration(run):
    if run["ended"] is None:
        return "-"
    s = run["ended"] - run["started"]
    if s < 0.1:
        return "under 0.1 s"
    if s < 60:
        return f"{s:.1f} s"
    m, s = divmod(round(s), 60)
    h, m = divmod(m, 60)
    return f"{h} h {m} min" if h else f"{m} min {s} s"


def build(experiment, runs, metric=None, goal=None):
    """The document as a list of blocks, which both formats render."""
    names = metric_names(runs)
    if metric and metric not in names:
        raise ValueError(f"no metric {metric!r}; logged: {', '.join(names) or 'none'}")
    metric = metric or pick_metric(runs)
    goal = goal or (goal_for(metric) if metric else "max")
    ranked = rank(runs, metric, goal) if metric else []
    params = list(dict.fromkeys(k for r in runs for k in r["params"]))
    varied = [p for p in params
              if len({json.dumps(r["params"].get(p), sort_keys=True) for r in runs}) > 1]
    fixed = [p for p in params if p not in varied]

    counts = {s: sum(r["status"] == s for r in runs) for s in ("finished", "failed", "running")}
    summary = [f"{len(runs)} run{'s' * (len(runs) != 1)}: "
               + ", ".join(f"{n} {s}" for s, n in counts.items() if n) + ".",
               f"First run {when(runs[0]['started'])}, latest {when(runs[-1]['started'])}."]
    if ranked:
        best = ranked[0]
        text = f"Best run: {best['name']} (#{best['id']}), {plain(metric).lower()}: {score(metric, final(best, metric))}"
        if varied:
            text += " with " + ", ".join(f"{plain(p).lower()} {num(best['params'].get(p))}" for p in varied)
        summary.append(text + ".")
        if len(ranked) > 1:
            summary.append(f"From worst to best, the runs ended between {score(metric, final(ranked[-1], metric))}"
                           f" and {score(metric, final(best, metric))}.")
        summary.append(f"Ranked by \"{plain(metric).lower()}\" at the end of training. "
                       f"{'Higher' if goal == 'max' else 'Lower'} is better.")

    order = ranked + [r for r in runs if r not in ranked]
    shown = sorted(order[:MAX_LINES], key=lambda r: r["id"])
    slots = {r["id"]: i for i, r in enumerate(shown, 1)}  # one colour per run, page-wide
    charts = {}
    for n in names:
        series = []
        for r in shown:
            pts = [p for p in r["metrics"].get(n, []) if math.isfinite(p[1])]
            if len(pts) > 1:
                series.append({"name": f"{r['name']} (#{r['id']})", "slot": slots[r["id"]], "points": pts})
        if series:
            charts[n] = series
    hero = {"title": experiment, "metric": metric, "summary": summary,
            "best": ranked[0]["name"] if ranked else None,
            "value": score(metric, final(ranked[0], metric)) if ranked else None,
            "settings": [(p, num(ranked[0]["params"].get(p))) for p in varied] if ranked else [],
            "chart": charts.pop(metric, None)}
    blocks = [("md-h1", experiment), ("html-hero", hero),
              ("md-p", f"Generated {when(datetime.now().timestamp())}."),
              ("md-h2", "Summary"), ("md-list", summary), ("html-h2", "How to read this report"),
              ("html-guide", GUIDE), ("h2", "Results"),
              ("table", ["Rank", "Run", "Status", *map(plain, varied), *map(plain, names), "Time"],
               [[str(i + 1) if r in ranked else "-", f"{r['name']} (#{r['id']})", r["status"],
                 *(num(r["params"].get(p)) for p in varied), *(score(n, final(r, n)) for n in names),
                 duration(r)] for i, r in enumerate(order)],
               [slots.get(r["id"], 0) for r in order])]
    if fixed:
        blocks += [("h2", "Settings shared by every run"),
                   ("table", ["Parameter", "Value"],
                    [[plain(p), num(runs[0]["params"].get(p))] for p in fixed])]

    if len(order) > MAX_LINES:
        blocks.append(("html-p", f"Showing {MAX_LINES} of {len(order)} runs in the charts, best first."))
    if charts:
        blocks += [("html-h2", "Training curves"), ("html-charts", charts)]

    blocks.append(("h2", "Run details"))
    for r in order:
        env = r["env"]
        commit = env.get("git_commit")
        rows = [["Started", when(r["started"])], ["Command", env["command"]],
                ["Python", env["python"]], ["System", env["system"]],
                ["Git commit", (commit + (" + uncommitted changes" if env["git_dirty"] else ""))
                 if commit else "not in a git repository"],
                *([f"Parameter: {k}", num(v)] for k, v in r["params"].items()),
                *([f"File: {a['path']}", f"{a['size']:,} bytes, sha256 {a['sha256']}"]
                  for a in r["artifacts"])]
        if r["error"]:
            rows.insert(0, ["Error", r["error"]])
        blocks.append(("details", f"{r['name']} (#{r['id']})", r["notes"], rows))
    return blocks


# ---------- Markdown ----------

def _md(text):
    text = re.sub(r"([\\`*_|<>\[\]])", r"\\\1", str(text))
    return re.sub(r"\s*\n\s*", " ", text)


def _md_table(head, rows):
    lines = [[_md(c) for c in head], ["---"] * len(head), *([_md(c) for c in r] for r in rows)]
    return "\n".join("| " + " | ".join(line) + " |" for line in lines)


def to_markdown(blocks):
    out = []
    for kind, *rest in blocks:
        kind = kind.removeprefix("md-")
        if kind in ("h1", "h2"):
            out.append("#" * int(kind[1]) + " " + _md(rest[0]))
        elif kind == "p":
            out.append(_md(rest[0]))
        elif kind == "list":
            out.append("\n".join("- " + _md(x) for x in rest[0]))
        elif kind == "table":
            out.append(_md_table(rest[0], rest[1]))
        elif kind == "details":
            title, notes, rows = rest
            out.append("### " + _md(title))
            if notes:
                out.append(_md(notes))
            out.append(_md_table(["Detail", "Value"], rows))
    return "\n\n".join(out) + "\n"


# ---------- HTML ----------

def _ticks(lo, hi, count=4):
    if lo == hi:
        pad = abs(lo) * 0.1 or 1
        lo, hi = lo - pad, hi + pad
    raw = (hi - lo) / count
    mag = 10 ** math.floor(math.log10(raw))
    step = next(m * mag for m in (1, 2, 5, 10) if m * mag >= raw)
    start = math.floor(lo / step)
    return [i * step for i in range(start, math.ceil(hi / step) + 1)]


def _chart(metric, series):
    w, h, left, right, top, bottom = 560, 290, 56, 16, 12, 44
    xs = [p[0] for s in series for p in s["points"]]
    ys = [p[1] for s in series for p in s["points"]]
    yt = _ticks(min(ys), max(ys))
    x0, x1, y0, y1 = min(xs), max(xs), yt[0], yt[-1]
    px = lambda x: left + (x - x0) / (x1 - x0) * (w - left - right)
    py = lambda y: h - bottom - (y - y0) / (y1 - y0) * (h - top - bottom)
    svg = [f'<svg viewBox="0 0 {w} {h}" role="img" aria-label="{escape(metric)} by step">']
    for t in yt:
        svg.append(f'<line class="grid" x1="{left}" x2="{w - right}" y1="{py(t):.1f}" y2="{py(t):.1f}"/>'
                   f'<text x="{left - 8}" y="{py(t) + 4:.1f}" text-anchor="end">{score(metric, t)}</text>')
    for t in [t for t in _ticks(x0, x1) if x0 <= t <= x1 and t == int(t)]:
        svg.append(f'<text x="{px(t):.1f}" y="{h - 24}" text-anchor="middle">{int(t)}</text>')
    svg.append(f'<text x="{(left + w - right) / 2}" y="{h - 3}" text-anchor="middle">Rounds of practice, from start to finish</text>')
    svg.append(f'<line class="cross" y1="{top}" y2="{h - bottom}" hidden/>')
    for s in series:
        path = " ".join(f"{px(x):.1f},{py(y):.1f}" for x, y in s["points"])
        ex, ey = s["points"][-1]
        svg.append(f'<polyline style="stroke:var(--s{s["slot"]})" points="{path}"/>'
                   f'<circle style="fill:var(--s{s["slot"]})" cx="{px(ex):.1f}" cy="{py(ey):.1f}" r="4"/>')
    svg.append("</svg>")
    legend = "".join(f'<span><i style="background:var(--s{s["slot"]})"></i>{escape(s["name"])}</span>'
                     for s in series)
    data = escape(json.dumps({"x0": x0, "x1": x1, "left": left, "right": w - right, "w": w,
                              "series": series, "percent": score(metric, 0.5).endswith("%")}))
    legend_html = f'<div class="legend">{legend}</div>' if len(series) > 1 else ""
    title = plain(metric) if len(series) > 1 else f"{plain(metric)}: {series[0]['name']}"
    return (f'<figure data-chart="{data}"><figcaption>{escape(title)}<p>{escape(caption(metric, series))}</p></figcaption>'
            f'{legend_html}{"".join(svg)}<div class="tip" hidden></div></figure>')


CSS = """
@font-face{font-family:Gabarito;src:url(fonts/gabarito.woff2) format("woff2");font-weight:400 900;font-display:swap}
@font-face{font-family:Atkinson;src:url(fonts/atkinson.woff2) format("woff2");font-weight:400 700;font-display:swap}
:root{color-scheme:light;--canvas:#f5faf6;--sheet:#fff;--ink:#29353c;--muted:#616b70;--line:#dfe3e2;--link:#1f6cc0;--marker:#ffdc74;--ring:#0000000f;
--s1:#257de0;--s2:#f47230;--s3:#00b894;--s4:#f2a600;--s5:#ee7fac;--s6:#008a17;--s7:#6a4ce2;--s8:#ec4647;
--lift:inset 0 0 0 1px var(--ring),0 2px 3px -1px #0000000a,0 5px 8px -3px #0000000a,0 12px 18px -6px #0000000a,0 24px 32px -12px #0000000a}
:root[data-theme=dark]{color-scheme:dark;--canvas:#0b151b;--sheet:#1b2930;--ink:#e1e5e8;--muted:#a3adb3;--line:#34434b;--link:#74b3f5;--marker:#5d4186;--ring:#ffffff14;
--s1:#338ced;--s2:#e76624;--s3:#00a888;--s4:#d28e05;--s5:#e24d8b;--s6:#0aac23;--s7:#9887ef;--s8:#eb6263}
*{box-sizing:border-box}html{font-size:max(16px,1.16vw)}
body{margin:0 auto;max-width:76rem;padding:0 clamp(1.15rem,5.5vw,5.7rem) 5rem;background:var(--canvas);color:var(--ink);font:400 1rem/1.5 Atkinson,system-ui,sans-serif}
h1,h2,p,li,summary{overflow-wrap:anywhere}
h1,h2{font-family:Gabarito,system-ui,sans-serif;font-weight:700;letter-spacing:-.015em;line-height:1.08}
h1{font-size:clamp(2.4rem,5vw,3.9rem);font-weight:800;margin:0}h2{font-size:2.1rem;margin:4.5rem 0 1.2rem}
header{display:flex;justify-content:space-between;align-items:center;min-height:4.75rem;font-weight:500}
header a{color:var(--link);text-underline-offset:.12em}
button{font:inherit;font-weight:500;color:var(--ink);background:none;border:0;border-radius:.4em;padding:.6rem 0;cursor:pointer;margin-left:auto}
button:hover{text-decoration:underline}:focus-visible{outline:3px solid #2377d2;outline-offset:3px}
.top{display:grid;grid-template-columns:5fr 6fr;gap:2rem 3.5rem;align-items:center;padding-top:2rem}.top.solo{grid-template-columns:1fr}.top>*{min-width:0}
.top p{font-size:1.2rem;line-height:1.6;margin:1.2rem 0}
.top ul{margin:0;padding:0;list-style:none;color:var(--muted)}.top li+li{margin-top:.35rem}
mark{background:var(--marker);color:inherit;font-weight:700;padding:.08em .12em;margin:0 -.12em;-webkit-box-decoration-break:clone;box-decoration-break:clone}
.scroll,figure,details{background:var(--sheet);border-radius:.75em;box-shadow:var(--lift)}
.charts{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,26rem),1fr));gap:1.6rem}
figure figcaption p{font-weight:400;font-size:1rem;line-height:1.5;color:var(--muted);margin:.3rem 0 .2rem}
figure{position:relative;margin:0;padding:1.5rem;max-width:44rem}figcaption{font-weight:700}
.legend{display:flex;flex-wrap:wrap;gap:.2rem 1.1rem;margin:.4rem 0 .7rem;font-size:.84rem;color:var(--muted)}
i{display:inline-block;width:.95em;height:.28em;border-radius:2px;margin-right:.5em;vertical-align:middle}
svg{display:block;width:100%;height:auto;touch-action:pan-y}svg text{fill:var(--muted);font-size:12px}
.grid{stroke:var(--line)}.cross{stroke:var(--muted)}
polyline{fill:none;stroke-width:2;stroke-linejoin:round}circle{stroke:var(--sheet);stroke-width:2}
.tip{position:absolute;top:8rem;pointer-events:none;background:var(--sheet);box-shadow:var(--lift);border-radius:.5em;padding:.6rem .8rem;font-size:.84rem;white-space:nowrap}
.tip[hidden],.cross[hidden]{display:none}
.scroll{overflow-x:auto;padding:.5rem 1.5rem}
table{border-collapse:collapse;width:100%;font-size:.94rem;font-variant-numeric:tabular-nums}
th,td{text-align:left;padding:.75rem 1.1rem .75rem .35rem;border-bottom:1px solid var(--line);vertical-align:top}
td:nth-child(2){min-width:8.5rem}tr:last-child td{border-bottom:0}
th{color:var(--muted);font-weight:500;white-space:nowrap}
tr.first td{background:var(--marker);font-weight:700}
.guide{max-width:46rem;padding-left:1.2rem;line-height:1.6}.guide li+li{margin-top:.5rem}
details{margin-bottom:.7rem;overflow:hidden}summary{padding:1rem 1.5rem;cursor:pointer;font-weight:700}
details .scroll{box-shadow:none}details p{margin:0;padding:0 1.85rem .4rem;color:var(--muted)}
details td:first-child{width:14rem;color:var(--muted)}details td:last-child{overflow-wrap:anywhere}
@media(max-width:56em){.top{grid-template-columns:1fr}}
@media(max-width:35em){figure{padding:1.1rem}svg text{font-size:17px}details td:first-child{width:7.5rem}}
@media print{button{display:none}}
"""

JS = """
const root = document.documentElement;
if (matchMedia('(prefers-color-scheme: dark)').matches) root.dataset.theme = 'dark';
const button = document.querySelector('button');
const label = () => { button.textContent = root.dataset.theme === 'dark' ? 'Light mode' : 'Dark mode'; };
button.addEventListener('click', () => {
  root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark'; label();
});
label();
for (const fig of document.querySelectorAll('figure[data-chart]')) {
  const d = JSON.parse(fig.dataset.chart), svg = fig.querySelector('svg');
  const tip = fig.querySelector('.tip'), cross = fig.querySelector('.cross');
  const steps = [...new Set(d.series.flatMap(s => s.points.map(p => p[0])))];
  const maps = d.series.map(s => new Map(s.points));
  svg.addEventListener('pointermove', e => {
    const box = svg.getBoundingClientRect();
    const x = (e.clientX - box.left) / box.width * d.w;
    const want = d.x0 + (x - d.left) / (d.right - d.left) * (d.x1 - d.x0);
    const step = steps.reduce((a, b) => Math.abs(b - want) < Math.abs(a - want) ? b : a);
    const at = d.left + (step - d.x0) / (d.x1 - d.x0) * (d.right - d.left);
    cross.setAttribute('x1', at); cross.setAttribute('x2', at); cross.removeAttribute('hidden');
    tip.replaceChildren(Object.assign(document.createElement('b'), {textContent: 'Round ' + step}));
    d.series.forEach((s, i) => {
      if (!maps[i].has(step)) return;
      const row = document.createElement('div'), key = document.createElement('i');
      key.style.background = `var(--s${s.slot})`;
      row.append(key, s.name + ': ' + (d.percent && maps[i].get(step) <= 1 ? Number((maps[i].get(step) * 100).toPrecision(4)) + '%' : Number(maps[i].get(step).toPrecision(4))));
      tip.append(row);
    });
    tip.hidden = false;
    const tw = tip.offsetWidth;
    const px = box.left - fig.getBoundingClientRect().left + at / d.w * box.width;
    tip.style.left = Math.max(0, px + 12 + tw > fig.clientWidth ? px - tw - 12 : px + 12) + 'px';
  });
  svg.addEventListener('pointerleave', () => { tip.hidden = true; cross.setAttribute('hidden', ''); });
}
"""


def _hero(d, home):
    if d["best"]:
        settings = " and ".join(f"{plain(k).lower()} {v}" for k, v in d["settings"])
        lead = (f'The winner is <mark>{escape(d["best"])}</mark>. {escape(plain(d["metric"]))}: '
                f'<mark>{escape(d["value"])}</mark>.' + (f" Setting used: {escape(settings)}." if settings else ""))
    else:
        lead = "No finished run to rank yet."
    facts = "".join(f"<li>{escape(x)}</li>" for x in d["summary"] if not x.startswith("Best run:"))
    chart = _chart(d["metric"], d["chart"]) if d["chart"] else ""
    link = f'<a href="{escape(home)}">About this project</a>' if home else ""
    return (f'<header>{link}<button type="button">Dark mode</button></header>'
            f'<section class="top{"" if chart else " solo"}"><div><h1>{escape(d["title"])}</h1>'
            f'<p>{lead}</p><ul>{facts}</ul></div>{chart}</section>')


def _html_table(head, rows, slots=None):
    body = []
    for n, row in enumerate(rows):
        cells = [escape(c) for c in row]
        if slots and slots[n]:  # the run's chart colour, next to its name
            cells[1] = f'<i style="background:var(--s{slots[n]})"></i>{cells[1]}'
        first = ' class="first"' if slots and row[0] == "1" else ""
        body.append(f"<tr{first}>" + "".join(f"<td>{c}</td>" for c in cells) + "</tr>")
    return ('<div class="scroll"><table><thead><tr>' + "".join(f"<th>{escape(c)}</th>" for c in head)
            + "</tr></thead><tbody>" + "".join(body) + "</tbody></table></div>")


def to_html(blocks, home=None):
    out = []
    for kind, *rest in blocks:
        kind = kind.removeprefix("html-")
        if kind in ("h2", "p"):
            out.append(f"<{kind}>{escape(rest[0])}</{kind}>")
        elif kind == "hero":
            out.append(_hero(rest[0], home))
        elif kind == "guide":
            out.append('<ul class="guide">' + "".join(f"<li>{escape(x)}</li>" for x in rest[0]) + "</ul>")
        elif kind == "charts":
            out.append('<div class="charts">' + "".join(_chart(*c) for c in rest[0].items()) + "</div>")
        elif kind == "table":
            out.append(_html_table(*rest))
        elif kind == "details":
            title, notes, rows = rest
            out.append(f"<details><summary>{escape(title)}</summary>"
                       + (f"<p>{escape(notes)}</p>" if notes else "")
                       + _html_table(["Detail", "Value"], rows) + "</details>")
    return ("<!DOCTYPE html>\n<html lang=\"en\"><head><meta charset=\"utf-8\">"
            "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">"
            f"<title>{escape(blocks[0][1])}</title><style>{CSS}</style></head><body>\n"
            + "\n".join(out) + f"\n<script>{JS}</script></body></html>\n")


def write_report(store, experiment, out="reports", metric=None, goal=None, site=None):
    """Write <out>/<experiment>.md and .html, plus <site>/report.html if asked; returns the paths."""
    runs = store.runs(experiment)
    if not runs:
        raise ValueError(f"no runs for experiment {experiment!r}")
    blocks = build(experiment, runs, metric, goal)
    folder = Path(out)
    folder.mkdir(parents=True, exist_ok=True)
    stem = re.sub(r"[^\w-]+", "-", experiment).strip("-") or "experiment"
    paths = folder / f"{stem}.md", folder / f"{stem}.html"
    paths[0].write_text(to_markdown(blocks), encoding="utf-8")
    paths[1].write_text(to_html(blocks), encoding="utf-8")
    if site:
        page = Path(site) / "report.html"
        page.parent.mkdir(parents=True, exist_ok=True)
        page.write_text(to_html(blocks, home="./"), encoding="utf-8")
        paths += (page,)
    return paths
