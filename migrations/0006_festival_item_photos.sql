-- 0006_festival_item_photos.sql
-- Guest photos of festival food and drink items, shared with everyone.
--
-- The image bytes live in R2 (binding PHOTOS); this table holds who sent each
-- photo, which item it shows and where it stands in moderation. A photo is
-- shown alongside its sender's own shared rating of the same item, joined from
-- festival_item_ratings on (festival_id, item_id, rater_id).
--
-- status:
--   pending  sent, waiting for review (PHOTO_MODERATION_MODE=review)
--   live     shown to everyone
--   hidden   taken down by reports or by review; bytes kept, reversible
--   removed  deleted by its sender or by review; bytes deleted from R2
--
-- Deliberately absent, as in 0002 and 0003: IP address, email, guest name,
-- device identifier, and any EXIF or location data (stripped on the device
-- and again by the server before the bytes are stored).

CREATE TABLE IF NOT EXISTS festival_item_photos (
  id            TEXT    PRIMARY KEY,           -- 32 hex chars, random
  festival_id   TEXT    NOT NULL,
  item_id       TEXT    NOT NULL,
  rater_id      TEXT    NOT NULL,

  width         INTEGER NOT NULL CHECK (width  BETWEEN 1 AND 4096),
  height        INTEGER NOT NULL CHECK (height BETWEEN 1 AND 4096),
  bytes         INTEGER NOT NULL CHECK (bytes  > 0),
  thumb_bytes   INTEGER NOT NULL CHECK (thumb_bytes > 0),

  status        TEXT    NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending', 'live', 'hidden', 'removed')),
  report_count  INTEGER NOT NULL DEFAULT 0,

  created_at    TEXT    NOT NULL,
  updated_at    TEXT    NOT NULL,
  reviewed_at   TEXT
);

-- The public read: every live photo in one festival, newest first.
CREATE INDEX IF NOT EXISTS idx_festival_item_photos_festival_status
  ON festival_item_photos (festival_id, status, created_at);

-- A guest's own photos, and the per-guest upload caps.
CREATE INDEX IF NOT EXISTS idx_festival_item_photos_rater
  ON festival_item_photos (rater_id, created_at);

-- One report per guest per photo; a second report from the same guest is a
-- no-op, so one person cannot hide a photo alone.
CREATE TABLE IF NOT EXISTS festival_photo_reports (
  photo_id    TEXT NOT NULL,
  rater_id    TEXT NOT NULL,
  reason      TEXT NOT NULL
              CHECK (reason IN ('inappropriate', 'not_this_item', 'spam', 'abusive', 'other')),
  created_at  TEXT NOT NULL,
  PRIMARY KEY (photo_id, rater_id)
);

-- Guests the reviewer has stopped from posting photos. Their existing photos
-- are hidden in the same review action.
CREATE TABLE IF NOT EXISTS festival_photo_bans (
  rater_id    TEXT PRIMARY KEY,
  created_at  TEXT NOT NULL
);
