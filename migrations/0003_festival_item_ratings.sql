-- 0003_festival_item_ratings.sql
-- Shared guest ratings for festival food and drink items.
--
-- Mirrors dining_ratings (0002/0004) column for column: Overall required,
-- Taste, Value and Quality optional, each 1-5 in half steps. One current
-- rating per (festival_id, item_id, rater_id); resubmission UPSERTs so a guest
-- cannot stack votes, and clearing deletes the row.
--
-- festival_id names one festival edition (lib/festivalRatingsKeys.ts) and
-- item_id is the item's stable id in that festival's menu data
-- ("<booth-id>/<item-id>"), the same id the iPhone app saves its journal
-- under. Only ids in the registry (lib/festivalRatings.ts) are accepted.
--
-- A separate table rather than rows in dining_ratings: a festival item is not
-- a restaurant venue, has no venueKey, and belongs to one festival edition.
--
-- No declared type, so no affinity: a TEXT '4.5' stays TEXT and the
-- typeof() guard refuses it (INTEGER affinity in 0002 would have coerced it).
-- The half-step CHECK: typeof() admits INTEGER and REAL only, so '4.5' as
-- TEXT is refused; `x * 2 = CAST(x * 2 AS INTEGER)` refuses 4.25 and 3.3.
--
-- Deliberately absent, as in 0002: IP address, email, guest name, location,
-- device fingerprint, item name, written review.

CREATE TABLE IF NOT EXISTS festival_item_ratings (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  festival_id  TEXT    NOT NULL,
  item_id      TEXT    NOT NULL,
  rater_id     TEXT    NOT NULL,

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

  -- hidden rows are retained for audit but excluded from every aggregate.
  status       TEXT    NOT NULL DEFAULT 'active'
               CHECK (status IN ('active', 'hidden')),

  created_at   TEXT    NOT NULL,
  updated_at   TEXT    NOT NULL,

  UNIQUE (festival_id, item_id, rater_id)
);

-- The public read is "every item in one festival", grouped by item.
CREATE INDEX IF NOT EXISTS idx_festival_item_ratings_festival_status
  ON festival_item_ratings (festival_id, status, item_id);

-- A guest's own ratings across one festival.
CREATE INDEX IF NOT EXISTS idx_festival_item_ratings_rater
  ON festival_item_ratings (rater_id, festival_id);
