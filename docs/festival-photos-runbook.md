# Festival dish photos: setup and review runbook

Guests share photos of festival food and drink from the Parkio app. Each photo
is shown on its dish with that guest's own shared rating of the dish. Image
bytes live in Cloudflare R2; who sent what, and where each photo stands in
review, live in the existing `parkio-history` D1 database (migration 0006).

## Before this code is merged

`wrangler.production.jsonc` binds the R2 bucket `parkio-dish-photos`, and the
daily publish workflow deploys production with that file every morning. **If
the code merges before the bucket exists, that deploy fails.** So do these
first, in order:

1. **Turn on R2.** Cloudflare dashboard → R2 Object Storage → finish the R2
   sign-up. The free tier covers 10 GB-month of storage, 1 million writes and
   10 million reads a month, and downloads are free. Cloudflare may ask for a
   payment method even though usage stays inside the free tier.
2. **Create the buckets** (Standard storage, automatic location):
   ```
   npx wrangler r2 bucket create parkio-dish-photos
   npx wrangler r2 bucket create parkio-dish-photos-preview
   ```
   Keep both private. Photos are served only through
   `/api/festival-photos/photo/<id>/<size>/`, which serves live photos only.
3. **Run migration 0006**, preview first, then production:
   ```
   npx wrangler d1 execute parkio-history-preview --remote --file migrations/0006_festival_item_photos.sql --config wrangler.jsonc
   npx wrangler d1 execute parkio-history --remote --file migrations/0006_festival_item_photos.sql --config wrangler.production.jsonc
   ```
   It only creates new tables and indexes; existing ratings are untouched.
4. **Set the reviewer token** (a long random string, at least 32 characters;
   keep it in a password manager):
   ```
   npx wrangler secret put PHOTO_REVIEW_TOKEN --config wrangler.production.jsonc
   ```
5. Merge, then let the next deploy (or a manual one) ship it.

## Moderation mode

`PHOTO_MODERATION_MODE` is unset by default, which means **review**: a new
photo waits until the reviewer approves it, and nobody else sees it until
then. Setting it to `open` makes new photos live at once, with reports and
the reviewer as the safety net. Review mode is the safer start for App Review.

Either way:

- Any guest can report a photo (inappropriate, not this item, spam, abusive,
  other). Two different guests reporting a live photo hide it automatically.
- A guest can block a sender in the app; their photos disappear on that
  device and an "abusive" report is filed.
- A guest can delete their own photo; both image files are deleted from R2.
- A banned guest can't send photos, and everything they had waiting or live
  is hidden.

## Reviewing

Open `https://parkio.info/admin/photos/` and paste the reviewer token. The
page lists photos waiting for review and live or hidden photos with new
reports, oldest first, with the dish, the reasons and the counts.

- **Approve**: make it live (or bring a hidden one back).
- **Hide**: take it down but keep it.
- **Delete**: mark it removed and delete both image files.
- **Ban sender**: stop that guest sending photos and hide all of theirs.

Aim to clear the queue within 24 hours; the Photo Rules page tells guests
reported photos are looked at within a day. A quick count of what's waiting:

```
npx wrangler d1 execute parkio-history --remote --config wrangler.production.jsonc --command \
  "SELECT status, COUNT(*) FROM festival_item_photos GROUP BY status"
```

## Limits

- Full photo: JPEG, long edge 320–2048 px, at most 1.5 MB. Thumbnail: JPEG,
  long edge at most 512 px, at most 200 KB. The app sends about 1600 px and
  400 px.
- EXIF (including GPS), XMP, IPTC and comments are stripped again on the
  server before storage, whatever the app did.
- 3 photos per guest per dish, 10 per guest per day, 5 upload tries a minute.
- 12 photos shown per dish, newest first.

At about 0.4 MB per photo with its thumbnail, the 10 GB free tier holds
roughly 25,000 photos.

## Turning it off

Unset the `PHOTOS` binding or the `RATINGS_IDENTITY_SECRET` and the photo
routes answer 503 `photos_unavailable`; the app hides the photo features. To
take everything down at once without a deploy:

```
npx wrangler d1 execute parkio-history --remote --config wrangler.production.jsonc --command \
  "UPDATE festival_item_photos SET status = 'hidden' WHERE status = 'live'"
```
