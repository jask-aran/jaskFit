-- jaskFit catalog: custom exercises, and foods typed in against a barcode.
-- Exercises: submissions come from the app; the review happens in chat, and an agent with
-- access to this database writes the decisions and publishes exercises.json to the update bucket.
CREATE TABLE IF NOT EXISTS submissions (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  install     TEXT NOT NULL,          -- random id made on the phone, nothing else about the person
  custom_id   TEXT NOT NULL,          -- the exercise's id in that phone's log
  name        TEXT NOT NULL,
  part        TEXT NOT NULL,
  equip       TEXT NOT NULL,
  cardio      INTEGER NOT NULL DEFAULT 0,
  extra       TEXT NOT NULL DEFAULT '{}',    -- tracks, unilateral, muscles, gear, grip; typed: a name only typed in a workout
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

-- Foods. food_entries keeps everything ever sent; products is the one answer per barcode that phones get.
CREATE TABLE IF NOT EXISTS food_entries (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  install     TEXT NOT NULL,
  barcode     TEXT NOT NULL,
  name        TEXT NOT NULL,
  brand       TEXT,
  base        TEXT NOT NULL,                 -- figures are per 100 g, per 100 ml or per serving
  kcal        REAL NOT NULL, p REAL NOT NULL, c REAL NOT NULL, f REAL NOT NULL,
  units       TEXT NOT NULL DEFAULT '[]',
  plausible   INTEGER NOT NULL,              -- 0: the figures can't be right; kept, never shown
  rejected    INTEGER NOT NULL DEFAULT 0,    -- 1: thrown out in review
  app         TEXT,
  received_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS food_entries_barcode ON food_entries (barcode, id);
CREATE TABLE IF NOT EXISTS products (
  barcode    TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  brand      TEXT,
  base       TEXT NOT NULL,
  kcal       REAL NOT NULL, p REAL NOT NULL, c REAL NOT NULL, f REAL NOT NULL,
  units      TEXT NOT NULL DEFAULT '[]',
  confirmed  INTEGER NOT NULL DEFAULT 0,     -- two phones or more agree, or reviewed
  contested  INTEGER NOT NULL DEFAULT 0,     -- as many phones say otherwise: worth a review
  locked     INTEGER NOT NULL DEFAULT 0,     -- reviewed: votes no longer change it
  updated_at INTEGER NOT NULL
) WITHOUT ROWID;
-- Foods typed in with no barcode. Read by whoever runs the catalog; never published to other phones.
CREATE TABLE IF NOT EXISTS own_foods (
  install     TEXT NOT NULL,
  food_id     TEXT NOT NULL,                 -- the food's id in that phone's log
  name        TEXT NOT NULL,
  brand       TEXT,
  base        TEXT NOT NULL,
  kcal        REAL NOT NULL, p REAL NOT NULL, c REAL NOT NULL, f REAL NOT NULL,
  units       TEXT NOT NULL DEFAULT '[]',
  app         TEXT,
  received_at INTEGER NOT NULL,
  PRIMARY KEY (install, food_id)
) WITHOUT ROWID;
-- How much each phone, and everyone, sent each day.
CREATE TABLE IF NOT EXISTS usage (day INTEGER NOT NULL, who TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, who)) WITHOUT ROWID;
-- Photos of labels, to tune the reading with. The photo itself is in the private bucket jaskfit-labels.
CREATE TABLE IF NOT EXISTS label_scans (
  id         TEXT PRIMARY KEY,
  install    TEXT NOT NULL,
  app        TEXT,
  barcode    TEXT,
  photo      TEXT,          -- its path in the bucket
  words      TEXT,          -- what the phone's text reader saw: [[text, corners…]…], or { far, near } of it
  phone      TEXT,          -- the figures the phone made of them
  sure       INTEGER,       -- 1: the phone's own figures agreed with each other
  model      TEXT, model_read TEXT, model_ms INTEGER, cost REAL,
  final      TEXT,          -- the food as saved: the right answer, once someone has checked it
  at         INTEGER NOT NULL
) WITHOUT ROWID;
