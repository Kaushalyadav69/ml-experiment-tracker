import math
import tempfile
import unittest
from pathlib import Path

import mltrack
from mltrack.cli import main
from mltrack.report import goal_for


class Tests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = Path(tmp.name)
        self.db = self.dir / "t.db"

    def add(self, name, values, metric="accuracy", **params):
        with mltrack.run("exp", name=name, params=params, db=self.db) as r:
            for v in values:
                r.log(**{metric: v})

    def report(self, **kw):
        md, html = mltrack.write_report(mltrack.Store(self.db), "exp", self.dir / "out", **kw)
        return md.read_text(), html.read_text()

    def test_logging_round_trip(self):
        self.add("a", [0.5, 0.9], lr=0.1)
        r = mltrack.Store(self.db).runs("exp")[0]
        self.assertEqual(r["metrics"]["accuracy"], [(1, 0.5), (2, 0.9)])
        self.assertEqual((r["status"], r["params"]), ("finished", {"lr": 0.1}))

    def test_failed_run_is_recorded_and_error_still_raised(self):
        with self.assertRaises(RuntimeError):
            with mltrack.run("exp", name="bad", db=self.db) as r:
                r.log(accuracy=0.99)
                raise RuntimeError("out of memory")
        self.add("good", [0.6])
        md, _ = self.report()
        self.assertIn("RuntimeError: out of memory", md)
        self.assertIn("Best run: good", md)

    def test_ranking_respects_direction(self):
        self.add("a", [0.2], metric="val_loss")
        self.add("b", [0.1], metric="val_loss")
        self.assertIn("Best run: b", self.report()[0])
        self.assertIn("Best run: a", self.report(goal="max")[0])
        self.assertEqual([goal_for(m) for m in ("RMSE", "val_loss", "f1", "accuracy")],
                         ["min", "min", "max", "max"])

    def test_nan_never_wins_or_breaks_the_report(self):
        self.add("nan", [0.5, math.nan])
        self.add("ok", [0.3, 0.4])
        self.assertIn("Best run: ok", self.report()[0])

    def test_text_is_escaped(self):
        self.add("<script>x|y</script>", [1, 2])
        md, html = self.report()
        self.assertNotIn("<script>x", html)
        self.assertIn(r"x\|y", md)

    def test_edge_cases_render(self):
        for i in range(10):
            self.add(f"flat{i}", [1, 1, 1])
        with mltrack.run("exp", db=self.db):
            pass  # no metrics at all
        self.assertIn("Showing 8 of 11", self.report()[1])

    def test_cli(self):
        self.assertEqual(main(["--db", str(self.db), "list"]), 1)
        self.add("a", [0.5])
        out = str(self.dir / "cli")
        self.assertEqual(main(["--db", str(self.db), "report", "-o", out]), 0)
        self.assertTrue((self.dir / "cli" / "exp.html").exists())
        self.assertEqual(main(["--db", str(self.db), "report", "--metric", "nope"]), 1)

    def test_site_is_one_experiment_as_report_html(self):
        self.add("a", [0.5])
        cmd = ["--db", str(self.db), "report", "-o", str(self.dir / "o"), "--site", str(self.dir / "site")]
        self.assertEqual(main(cmd), 0)
        self.assertIn("exp", (self.dir / "site" / "report.html").read_text())
        with mltrack.run("other", db=self.db) as r:
            r.log(accuracy=1)
        self.assertEqual(main(cmd), 1)


if __name__ == "__main__":
    unittest.main()
