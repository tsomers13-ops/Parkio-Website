-- 0004_dining_ratings_half_stars.sql
-- Restaurant ratings take half stars: 1, 1.5, 2 … 5.
--
-- SQLite cannot change a CHECK constraint in place, so the table is rebuilt:
-- create the new shape, copy every row as it is (ids, statuses and
-- timestamps included), drop the old table, rename. Every existing rating is
-- a whole star, which the new CHECK still accepts, so nothing is converted
-- and every aggregate reads the same before and after.
--
-- The columns carry no declared type, so no affinity coerces a TEXT '4.5'
-- into a number behind the CHECK's back. The new CHECK, as in 0003: typeof() admits INTEGER and REAL only, so '4.5'
-- as TEXT is still refused, and `x * 2 = CAST(x * 2 AS INTEGER)` refuses
-- anything between half steps (4.25, 3.3).
--
-- Run once, after 0002. Before running it on Production, check the row count
-- (SELECT COUNT(*) FROM dining_ratings) and compare it after.

CREATE TABLE dining_ratings_half (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  venue_key   TEXT    NOT NULL,
  rater_id    TEXT    NOT NULL,

  overall NOT NULL
              CHECK (typeof(overall) IN ('integer', 'real') AND overall BETWEEN 1 AND 5
                     AND overall * 2 = CAST(overall * 2 AS INTEGER)),
  taste
              CHECK (taste IS NULL OR (typeof(taste) IN ('integer', 'real') AND taste BETWEEN 1 AND 5
                     AND taste * 2 = CAST(taste * 2 AS INTEGER))),
  value
              CHECK (value IS NULL OR (typeof(value) IN ('integer', 'real') AND value BETWEEN 1 AND 5
                     AND value * 2 = CAST(value * 2 AS INTEGER))),
  quality
              CHECK (quality IS NULL OR (typeof(quality) IN ('integer', 'real') AND quality BETWEEN 1 AND 5
                     AND quality * 2 = CAST(quality * 2 AS INTEGER))),

  status      TEXT    NOT NULL DEFAULT 'active'
              CHECK (status IN ('active', 'hidden')),

  created_at  TEXT    NOT NULL,
  updated_at  TEXT    NOT NULL,

  UNIQUE (venue_key, rater_id)
);

INSERT INTO dining_ratings_half
  (id, venue_key, rater_id, overall, taste, value, quality, status, created_at, updated_at)
SELECT id, venue_key, rater_id, overall, taste, value, quality, status, created_at, updated_at
FROM dining_ratings;

DROP TABLE dining_ratings;

ALTER TABLE dining_ratings_half RENAME TO dining_ratings;

CREATE INDEX IF NOT EXISTS idx_dining_ratings_venue_status
  ON dining_ratings (venue_key, status);
