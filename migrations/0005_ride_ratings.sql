-- 0005_ride_ratings.sql
-- Shared guest ratings for rides, shows and other attractions.
--
-- One Overall score per guest per attraction, 1-5 in half steps, averaged
-- across everyone exactly like restaurant and festival ratings. One current
-- rating per (ride_key, rater_id); resubmission UPSERTs so a guest cannot
-- stack votes, and clearing deletes the row.
--
-- ride_key is the Website-owned immutable identity from lib/rideRatingKeys.ts,
-- never a display name or a stableID, so a ride Disney renames keeps its
-- ratings. Only keys in that registry are accepted.
--
-- No declared type on overall, so no affinity: a TEXT '4.5' stays TEXT and the
-- typeof() guard refuses it. `x * 2 = CAST(x * 2 AS INTEGER)` refuses 4.25.
--
-- Deliberately absent, as in 0002: IP address, email, guest name, location,
-- device fingerprint, attraction name, written review.

CREATE TABLE IF NOT EXISTS ride_ratings (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  ride_key     TEXT    NOT NULL,
  rater_id     TEXT    NOT NULL,

  overall NOT NULL
               CHECK (typeof(overall) IN ('integer', 'real') AND overall BETWEEN 1 AND 5
                      AND overall * 2 = CAST(overall * 2 AS INTEGER)),

  -- hidden rows are retained for audit but excluded from every aggregate.
  status       TEXT    NOT NULL DEFAULT 'active'
               CHECK (status IN ('active', 'hidden')),

  created_at   TEXT    NOT NULL,
  updated_at   TEXT    NOT NULL,

  UNIQUE (ride_key, rater_id)
);

-- The public read is "every ride", grouped by ride.
CREATE INDEX IF NOT EXISTS idx_ride_ratings_status_key
  ON ride_ratings (status, ride_key);

-- A guest's own ratings.
CREATE INDEX IF NOT EXISTS idx_ride_ratings_rater
  ON ride_ratings (rater_id);
