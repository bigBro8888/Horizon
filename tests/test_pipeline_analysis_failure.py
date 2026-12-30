"""Do not treat a total AI outage as a successful empty digest."""
import asyncio
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from rich.console import Console

from src.ai.analyzer import ANALYSIS_FAILED_FLAG
from src.models import ContentItem, SourceType
from src.orchestrator import HorizonOrchestrator


def test_total_ai_failure_stops_before_issue_generation(monkeypatch):
    item = ContentItem(
        id="rss:test", title="Example", url="https://example.com/news",
        source_type=SourceType.RSS, published_at=datetime.now(timezone.utc),
        ai_score=0.0, metadata={ANALYSIS_FAILED_FLAG: True},
    )
    orchestrator = HorizonOrchestrator.__new__(HorizonOrchestrator)
    orchestrator.console = Console(record=True)
    orchestrator.email_manager = None
    orchestrator.webhook_notifier = None
    orchestrator.config = SimpleNamespace()
    monkeypatch.setattr(orchestrator, "fetch_all_sources", AsyncMock(return_value=[item]))
    monkeypatch.setattr(orchestrator, "_analyze_content", AsyncMock(return_value=[item]))
    enrich = AsyncMock()
    monkeypatch.setattr(orchestrator, "_enrich_important_items", enrich)
    with pytest.raises(RuntimeError, match="AI analysis failed for every"):
        asyncio.run(orchestrator.run(force_hours=24))
    enrich.assert_not_awaited()
