PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS sources (
  filename TEXT PRIMARY KEY, kind TEXT, batch TEXT, description TEXT,
  status TEXT, file_label TEXT, message_label TEXT, file_url TEXT, message_url TEXT
) STRICT;
CREATE TABLE IF NOT EXISTS exercises (
  id INTEGER PRIMARY KEY, muscle TEXT NOT NULL, name TEXT NOT NULL,
  status TEXT, rule TEXT, alias_of INTEGER REFERENCES exercises
) STRICT;
CREATE TABLE IF NOT EXISTS workouts (
  id TEXT PRIMARY KEY, date TEXT NOT NULL, start TEXT, title TEXT NOT NULL,
  duration_s INTEGER, rest_s INTEGER, completion REAL, kcal REAL, steps INTEGER,
  bpm INTEGER, reps INTEGER, planned_reps INTEGER, kg REAL, planned_kg REAL,
  cardio_min REAL, planned_cardio_min REAL, set_count INTEGER,
  source TEXT REFERENCES sources, notes TEXT
) STRICT;
CREATE TABLE IF NOT EXISTS sets (
  id TEXT PRIMARY KEY, workout_id TEXT NOT NULL REFERENCES workouts,
  recorded TEXT NOT NULL, exercise_id INTEGER NOT NULL REFERENCES exercises,
  number INTEGER NOT NULL CHECK(number>0), weight REAL, weight_type TEXT NOT NULL,
  assistance REAL, reps INTEGER NOT NULL CHECK(reps>0), multiplier INTEGER,
  kg REAL, comment TEXT, correction TEXT, source TEXT REFERENCES sources,
  verification TEXT, UNIQUE(workout_id, exercise_id, number)
) STRICT;
CREATE INDEX IF NOT EXISTS exercise_history ON sets(exercise_id, workout_id);
CREATE TABLE IF NOT EXISTS checks (label TEXT PRIMARY KEY, result ANY, status TEXT, note TEXT) STRICT;
CREATE TABLE IF NOT EXISTS metadata (label TEXT, value ANY) STRICT;
CREATE TABLE IF NOT EXISTS plans (
  id TEXT PRIMARY KEY REFERENCES workouts(id) ON DELETE CASCADE
) STRICT;
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY, role TEXT NOT NULL, content TEXT NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS tool_logs (
  message INTEGER PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE,
  calls TEXT NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS provider (
  id INTEGER PRIMARY KEY CHECK(id=1), url TEXT NOT NULL, model TEXT NOT NULL, secret BLOB NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS threads (
  id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '', through_id INTEGER NOT NULL DEFAULT 0,
  revision INTEGER NOT NULL DEFAULT 0
) STRICT;
CREATE TABLE IF NOT EXISTS assistant_state (
  id INTEGER PRIMARY KEY CHECK(id=1), active INTEGER NOT NULL REFERENCES threads,
  profile TEXT NOT NULL DEFAULT '', memory TEXT NOT NULL DEFAULT '',
  version INTEGER NOT NULL DEFAULT 0, capacity INTEGER NOT NULL DEFAULT 32768
) STRICT;
INSERT INTO threads(id,title) SELECT 1,'Первый диалог' WHERE NOT EXISTS (SELECT 1 FROM threads);
INSERT INTO assistant_state(id,active) SELECT 1,1 WHERE NOT EXISTS (SELECT 1 FROM assistant_state);
CREATE TABLE IF NOT EXISTS suggestions (
  message INTEGER PRIMARY KEY REFERENCES messages ON DELETE CASCADE,
  proposed TEXT NOT NULL, version INTEGER NOT NULL, decision TEXT
) STRICT;
