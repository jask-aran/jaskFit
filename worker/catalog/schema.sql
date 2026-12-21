-- jaskFit custom exercise catalog. Submissions come from the app; the review happens in chat, and an agent with
-- access to this database writes the decisions and publishes exercises.json to the update bucket.
CREATE TABLE IF NOT EXISTS submissions (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  install     TEXT NOT NULL,          -- random id made on the phone, nothing else about the person
  custom_id   TEXT NOT NULL,          -- the exercise's id in that phone's log
  name        TEXT NOT NULL,
  part        TEXT NOT NULL,
  equip       TEXT NOT NULL,
  cardio      INTEGER NOT NULL DEFAULT 0,
  app         TEXT,
  received_at INTEGER NOT NULL,
  status      TEXT NOT NULL DEFAULT 'new',   -- new | accepted | merged | rejected
  variant_id  TEXT,                          -- set when accepted or merged into an official variant
  note        TEXT,
  UNIQUE (install, custom_id)
);
CREATE INDEX IF NOT EXISTS submissions_status ON submissions (status, received_at);

CREATE TABLE IF NOT EXISTS movements (
  id      TEXT PRIMARY KEY,               -- e.g. incline-bench-press
  name    TEXT NOT NULL,
  part    TEXT NOT NULL,
  pattern TEXT
);
CREATE TABLE IF NOT EXISTS variants (
  id          TEXT PRIMARY KEY,           -- e.g. incline-bench-press.smith
  movement_id TEXT NOT NULL REFERENCES movements (id),
  name        TEXT NOT NULL UNIQUE,       -- the name sets carry, "Incline bench press, Smith"
  equip       TEXT NOT NULL,
  cardio      INTEGER NOT NULL DEFAULT 0,
  replaces    TEXT NOT NULL DEFAULT '[]'  -- JSON list of typed names this variant stands for
);
CREATE TABLE IF NOT EXISTS catalog_versions (
  version      INTEGER PRIMARY KEY,
  published_at INTEGER NOT NULL,
  note         TEXT
);
