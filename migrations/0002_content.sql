CREATE TABLE IF NOT EXISTS articles (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  issue_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  rank INTEGER NOT NULL DEFAULT 1,
  score REAL,
  source TEXT NOT NULL DEFAULT 'manual',
  author TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '',
  image_url TEXT NOT NULL DEFAULT '',
  tags_json TEXT NOT NULL DEFAULT '[]',
  title_zh TEXT NOT NULL DEFAULT '',
  title_en TEXT NOT NULL DEFAULT '',
  summary_zh TEXT NOT NULL DEFAULT '',
  summary_en TEXT NOT NULL DEFAULT '',
  body_zh TEXT NOT NULL DEFAULT '',
  body_en TEXT NOT NULL DEFAULT '',
  background_zh TEXT NOT NULL DEFAULT '',
  background_en TEXT NOT NULL DEFAULT '',
  discussion_zh TEXT NOT NULL DEFAULT '',
  discussion_en TEXT NOT NULL DEFAULT '',
  sources_json TEXT NOT NULL DEFAULT '[]',
  published_at TEXT,
  fetched_at TEXT,
  generated_at TEXT,
  updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_articles_status_date
  ON articles (status, issue_date DESC);

CREATE INDEX IF NOT EXISTS idx_articles_slug
  ON articles (slug);

CREATE INDEX IF NOT EXISTS idx_articles_updated
  ON articles (updated_at DESC);
