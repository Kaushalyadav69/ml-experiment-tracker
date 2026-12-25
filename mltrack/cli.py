import argparse
import json
import math
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path

from .report import duration, final, metric_names, num, when, write_report
from .store import DEFAULT_DB, Store


def ask_api(site, route, experiment, runs, metric=None, goal=None):
    """Send recorded runs to the website's API and return its answer."""
    def points(values):
        good = [v for _, v in values if math.isfinite(v)]
        return good[::math.ceil(len(good) / 200)][:200] + good[-1:]  # keep the final value

    data = {"experiment": experiment, "runs": [
        {"name": r["name"], "status": r["status"], "params": r["params"],
         "metrics": {k: points(v) for k, v in r["metrics"].items() if any(math.isfinite(x) for _, x in v)},
         **({"notes": r["notes"][:500]} if r["notes"].strip() else {})} for r in runs[-50:]]}
    data.update({k: v for k, v in (("metric", metric), ("goal", goal)) if v})
    request = urllib.request.Request(
        site.rstrip("/") + f"/api/v1/{route}", json.dumps(data).encode(),
        {"Authorization": "Bearer " + os.environ.get("MLTRACK_API_KEY", ""),
         "Content-Type": "application/json",
         "X-Gemini-Key": os.environ.get("GEMINI_API_KEY", "")})
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            return json.load(response)
    except urllib.error.HTTPError as e:
        try:
            raise ValueError(json.load(e)["error"]["message"]) from None
        except (KeyError, TypeError, json.JSONDecodeError):
            raise ValueError(f"the API returned error {e.code}") from None
    except OSError as e:
        raise ValueError(f"could not reach {site}: {e}") from None


def main(argv=None):
    p = argparse.ArgumentParser(prog="mltrack", description="Track ML runs and generate their documentation.")
    p.add_argument("--db", default=os.environ.get("MLTRACK_DB") or DEFAULT_DB,
                   help="database file (default: %(default)s)")
    sub = p.add_subparsers(dest="command", required=True)
    c = sub.add_parser("list", help="list runs")
    c.add_argument("experiment", nargs="?")
    c = sub.add_parser("report", help="write the Markdown and HTML documentation")
    c.add_argument("experiment", nargs="?", help="default: every experiment")
    c.add_argument("-o", "--out", default="reports", help="output folder (default: %(default)s)")
    c.add_argument("--metric", help="metric to rank runs by")
    c.add_argument("--goal", choices=["min", "max"], help="is lower or higher better")
    c.add_argument("--site", metavar="FOLDER",
                   help="also save the HTML report as FOLDER/report.html, for the website")
    c = sub.add_parser("document", help="have Gemini explain an experiment, through the web API")
    c.add_argument("experiment")
    c.add_argument("--api", required=True, metavar="SITE", help="address of the website")
    c.add_argument("-o", "--out", default="reports", help="output folder (default: %(default)s)")
    c.add_argument("--metric")
    c.add_argument("--goal", choices=["min", "max"])
    c = sub.add_parser("push", help="save an experiment to your account on the website")
    c.add_argument("experiment")
    c.add_argument("--api", required=True, metavar="SITE", help="address of the website")
    args = p.parse_args(argv)

    if not os.path.exists(args.db):
        print(f"No database at {args.db}. Log a run first, or pass --db.", file=sys.stderr)
        return 1
    store = Store(args.db)
    runs = store.runs(args.experiment)
    if not runs:
        print("No runs found.", file=sys.stderr)
        return 1

    if args.command == "list":
        for r in runs:
            values = ", ".join(f"{k}={num(final(r, k))}" for k in metric_names([r]))
            print(f"#{r['id']}  {r['experiment']}/{r['name']}  {r['status']}  "
                  f"{when(r['started'])}  {duration(r)}  {values}")
        return 0
    if args.command == "push":
        try:
            saved = ask_api(args.api, "runs", args.experiment, runs)["saved"]
        except ValueError as e:
            print(f"Error: {e}", file=sys.stderr)
            return 1
        print(f"Saved {saved} runs to {args.api}")
        return 0
    if args.command == "document":
        try:
            text = ask_api(args.api, "document", args.experiment, runs, args.metric, args.goal)["markdown"]
        except ValueError as e:
            print(f"Error: {e}", file=sys.stderr)
            return 1
        path = Path(args.out) / "explained.md"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
        print(path)
        return 0
    experiments = list(dict.fromkeys(r["experiment"] for r in runs))
    if args.site and len(experiments) > 1:
        print(f"Error: --site needs one experiment: {', '.join(experiments)}", file=sys.stderr)
        return 1
    try:
        for experiment in experiments:
            for path in write_report(store, experiment, args.out, args.metric, args.goal, args.site):
                print(path)
    except ValueError as e:
        print(f"Error: {e}", file=sys.stderr)
        return 1
    return 0
