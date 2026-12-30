"""Offline regression tests for the static export health checker."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from scripts.check_static_site import inspect_site


class StaticSiteCheckTests(unittest.TestCase):
    def setUp(self):
        self.tmp = TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        (self.root / "data").mkdir()

    def write_feed(self, issues, articles):
        (self.root / "data/feed.json").write_text(
            json.dumps({"issues": issues, "articles": articles}), encoding="utf-8"
        )

    def add_article(self, day, slug, both=True):
        for prefix in ("article", "en/article") if both else ("article",):
            path = self.root / prefix / slug / "index.html"
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text("<html></html>", encoding="utf-8")
        return {"issue_date": day, "slug": slug, "path": f"/article/{slug}"}

    def test_healthy_snapshot(self):
        article = self.add_article("2026-01-01", "hello")
        self.write_feed([{"date": "2026-01-01", "count": 1}], [article])
        errors, warnings, stats = inspect_site(self.root)
        self.assertEqual((errors, warnings), ([], []))
        self.assertEqual(stats["last_nonempty_issue"], "2026-01-01")

    def test_empty_streak(self):
        article = self.add_article("2026-01-01", "hello")
        self.write_feed(
            [{"date": f"2026-01-0{day}", "count": int(day == 1)} for day in range(1, 5)],
            [article],
        )
        errors, warnings, stats = inspect_site(self.root)
        self.assertFalse(errors)
        self.assertTrue(warnings)
        self.assertEqual(stats["consecutive_empty_days"], 3)

    def test_single_empty_day(self):
        article = self.add_article("2026-01-01", "hello")
        self.write_feed([{"date": "2026-01-01", "count": 1}, {"date": "2026-01-02", "count": 0}], [article])
        self.assertEqual(inspect_site(self.root)[:2], ([], []))

    def test_count_mismatch_and_missing_translation(self):
        article = self.add_article("2026-01-01", "hello", both=False)
        self.write_feed([{"date": "2026-01-01", "count": 2}], [article])
        errors, _, _ = inspect_site(self.root)
        self.assertTrue(any("en/article/hello/index.html" in e for e in errors))
        self.assertTrue(any("differs" in e for e in errors))

    def test_invalid_path(self):
        self.write_feed([{"date": "2026-01-01", "count": 1}], [
            {"issue_date": "2026-01-01", "slug": "../outside", "path": "/article/../outside"}
        ])
        self.assertTrue(inspect_site(self.root)[0])

    def test_empty_feed(self):
        self.write_feed([], [])
        self.assertTrue(inspect_site(self.root)[1])


if __name__ == "__main__":
    unittest.main()
