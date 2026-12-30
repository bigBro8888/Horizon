"""Check an already exported Now AI News site without network access or secrets.

Exit status: 0 = healthy, 1 = inconsistent export, 2 = consecutive empty issues
or no published articles. An isolated empty day is not necessarily a failure.
"""
from __future__ import annotations

import argparse
import json
from collections import Counter
from datetime import date, timedelta
from pathlib import Path
from typing import Any


def inspect_site(root: Path, max_empty_days: int = 3) -> tuple[list[str], list[str], dict[str, Any]]:
    errors: list[str] = []
    warnings: list[str] = []
    stats: dict[str, Any] = {}
    try:
        feed = json.loads((root / "data/feed.json").read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        return [f"Cannot read feed.json: {exc}"], warnings, stats
    if not isinstance(feed, dict) or not isinstance(feed.get("issues"), list) or not isinstance(feed.get("articles"), list):
        return ["feed.json must contain issues and articles arrays."], warnings, stats

    issues: dict[date, int] = {}
    for issue in feed["issues"]:
        try:
            if not isinstance(issue, dict):
                raise ValueError("issue must be an object")
            day = date.fromisoformat(issue["date"])
            count = issue["count"]
            if type(count) is not int or count < 0 or day in issues:
                raise ValueError("invalid count or duplicate date")
            issues[day] = count
        except (KeyError, TypeError, ValueError):
            errors.append("Invalid or duplicate issue metadata.")
    observed: Counter[date] = Counter()
    slugs: set[str] = set()
    for article in feed["articles"]:
        try:
            if not isinstance(article, dict):
                raise ValueError("article must be an object")
            day = date.fromisoformat(article["issue_date"])
            slug = article["slug"]
            path = article["path"]
            if not isinstance(slug, str) or not slug or slug in {".", ".."} or "/" in slug or "\\" in slug:
                raise ValueError("invalid article slug")
            if path != f"/article/{slug}":
                raise ValueError("invalid article path")
        except (KeyError, TypeError, ValueError):
            errors.append("Invalid article metadata or path.")
            continue
        if slug in slugs:
            errors.append(f"Duplicate article slug: {slug}")
        slugs.add(slug)
        observed[day] += 1
        for prefix in ("article", "en/article"):
            if not (root / prefix / slug / "index.html").is_file():
                errors.append(f"Missing {prefix}/{slug}/index.html")
    for day in sorted(issues.keys() | observed.keys()):
        if day not in issues or issues[day] != observed[day]:
            errors.append(f"{day}: issue count {issues.get(day, 'missing')} differs from feed count {observed[day]}")

    streak = 0
    latest = max(issues, default=None)
    cursor = latest
    while cursor is not None and issues.get(cursor) == 0:
        streak += 1
        cursor -= timedelta(days=1)
    last_nonempty = max((day for day, count in issues.items() if count), default=None)
    stats = {
        "issues": len(issues),
        "articles": len(feed["articles"]),
        "latest_issue": latest.isoformat() if latest else None,
        "last_nonempty_issue": last_nonempty.isoformat() if last_nonempty else None,
        "consecutive_empty_days": streak,
    }
    if not feed["articles"]:
        warnings.append("No published articles in the export.")
    if streak >= max_empty_days:
        warnings.append(f"{streak} consecutive empty daily issues; inspect generator logs and configuration.")
    return errors, warnings, stats


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path("public"))
    parser.add_argument("--max-empty-days", type=int, default=3)
    args = parser.parse_args()
    if args.max_empty_days < 1:
        parser.error("--max-empty-days must be at least 1")
    errors, warnings, stats = inspect_site(args.root, args.max_empty_days)
    print(json.dumps(stats, ensure_ascii=False, sort_keys=True))
    for message in errors:
        print(f"ERROR: {message}")
    for message in warnings:
        print(f"WARNING: {message}")
    return 1 if errors else 2 if warnings else 0


if __name__ == "__main__":
    raise SystemExit(main())
