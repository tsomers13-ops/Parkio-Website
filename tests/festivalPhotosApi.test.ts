import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  AUTO_HIDE_REPORTS,
  MAX_PHOTOS_PER_ITEM_PER_GUEST,
  checkUploadedJpeg,
  isPhotoId,
  stripJpegMetadata,
  uploaderKey,
} from "@/lib/festivalPhotos";
import { FESTIVAL_OF_THE_HOLIDAYS_2026 } from "@/lib/festivalRatings";
import { issueNativeCredential } from "@/lib/ratingsNativeIdentity";

/**
 * Festival dish photos, run against the same sqlite3-backed D1 double as the
 * festival ratings tests (REAL migrations 0003 and 0006), and an in-memory R2
 * double.
 */

const SECRET = "test-identity-secret-not-real";
const REVIEW_TOKEN = "review-token-for-tests-only-0123456789abcdef";
const FEST = FESTIVAL_OF_THE_HOLIDAYS_2026;
const ITEM = "seasons-eatings/reuben-croquettes";
const BASE = "https://parkio.info/api/festival-photos";

// ── JPEG fixtures ───────────────────────────────────────────────────────────

function segment(marker: number, payload: number[]): number[] {
  const len = payload.length + 2;
  return [0xff, marker, (len >> 8) & 0xff, len & 0xff, ...payload];
}
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

/** A structurally valid JPEG: SOI, APP0, optional metadata, SOF0, SOS, data, EOI. */
function jpeg(width: number, height: number, withMetadata = true): Uint8Array {
  const bytes = [
    0xff, 0xd8,
    ...segment(0xe0, [...ascii("JFIF\0"), 1, 1, 0, 0, 1, 0, 1, 0, 0]),
    ...(withMetadata
      ? [
          ...segment(0xe1, [...ascii("Exif\0\0"), ...ascii("GPSLatitude 28.3747 GPSLongitude -81.5494")]),
          ...segment(0xe1, ascii("http://ns.adobe.com/xap/1.0/\0<x:xmpmeta>GPS</x:xmpmeta>")),
          ...segment(0xed, ascii("Photoshop 3.0\0IPTC")),
          ...segment(0xfe, ascii("taken at Epcot by Pat")),
          ...segment(0xe2, [...ascii("ICC_PROFILE\0"), 1, 1, 0, 0]),
        ]
      : []),
    ...segment(0xc0, [8, (height >> 8) & 0xff, height & 0xff, (width >> 8) & 0xff, width & 0xff, 1, 1, 0x11, 0]),
    ...segment(0xda, [1, 1, 0, 0, 0x3f, 0]),
    0x12, 0x34, 0x56, 0xff, 0x00, 0x78,
    0xff, 0xd9,
  ];
  return Uint8Array.from(bytes);
}

const contains = (haystack: Uint8Array, needle: string) =>
  Buffer.from(haystack).includes(Buffer.from(needle, "latin1"));

describe("JPEG metadata stripping", () => {
  it("removes EXIF (with GPS), XMP, IPTC and comments, keeps JFIF, ICC and image data", () => {
    const input = jpeg(1600, 1200);
    expect(contains(input, "GPSLatitude")).toBe(true);
    const out = stripJpegMetadata(input);
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.width).toBe(1600);
    expect(out.height).toBe(1200);
    for (const gone of ["Exif", "GPS", "xmpmeta", "Photoshop", "taken at Epcot"]) {
      expect(contains(out.bytes, gone), gone).toBe(false);
    }
    expect(contains(out.bytes, "JFIF")).toBe(true);
    expect(contains(out.bytes, "ICC_PROFILE")).toBe(true);
    // Same image data and end marker.
    expect([...out.bytes.slice(-8)]).toEqual([0x12, 0x34, 0x56, 0xff, 0x00, 0x78, 0xff, 0xd9]);
    // Stripping is idempotent.
    const again = stripJpegMetadata(out.bytes);
    expect(again.ok && Buffer.from(again.bytes).equals(Buffer.from(out.bytes))).toBe(true);
  });

  it("refuses things that aren't JPEGs or are cut short", () => {
    expect(stripJpegMetadata(Uint8Array.from([0x89, 0x50, 0x4e, 0x47])).ok).toBe(false);
    expect(stripJpegMetadata(jpeg(800, 600).slice(0, 30)).ok).toBe(false);
    expect(stripJpegMetadata(Uint8Array.from([0xff, 0xd8, 0xff, 0xd9])).ok).toBe(false);
  });

  it("holds each role to its size limits", () => {
    expect(checkUploadedJpeg(jpeg(1600, 1200), "full").ok).toBe(true);
    expect(checkUploadedJpeg(jpeg(4000, 3000), "full").ok).toBe(false);
    expect(checkUploadedJpeg(jpeg(200, 150), "full").ok).toBe(false);
    expect(checkUploadedJpeg(jpeg(400, 300), "thumb").ok).toBe(true);
    expect(checkUploadedJpeg(jpeg(1600, 1200), "thumb").ok).toBe(false);
  });
});

// ── D1 and R2 doubles ───────────────────────────────────────────────────────

let dir: string;
let db: string;

function sql(query: string): string {
  return execFileSync("sqlite3", [db, query], { encoding: "utf8" }).trim();
}
function literal(v: unknown): string {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "number") return String(v);
  return `'${String(v).replace(/'/g, "''")}'`;
}
function run(query: string, bound: unknown[]): string {
  let i = 0;
  const q = query.replace(/\?/g, () => literal(bound[i++]));
  return execFileSync("sqlite3", ["-json", db, `${q};`], { encoding: "utf8", stdio: "pipe" }).trim();
}
function makeDb() {
  return {
    prepare(query: string) {
      let bound: unknown[] = [];
      const stmt = {
        bind(...values: unknown[]) {
          bound = values;
          return stmt;
        },
        async first<T>(): Promise<T | null> {
          const out = run(query, bound);
          return out ? ((JSON.parse(out) as T[])[0] ?? null) : null;
        },
        async all<T>(): Promise<{ results: T[] }> {
          const out = run(query, bound);
          return { results: out ? (JSON.parse(out) as T[]) : [] };
        },
        async run() {
          run(query, bound);
        },
      };
      return stmt;
    },
  };
}

const objects = new Map<string, Uint8Array>();
const bucket = {
  async put(key: string, value: Uint8Array | ArrayBuffer) {
    objects.set(key, new Uint8Array(value));
  },
  async get(key: string) {
    const v = objects.get(key);
    return v ? { body: new Response(new Uint8Array(v)).body, size: v.length } : null;
  },
  async delete(keys: string | string[]) {
    for (const k of Array.isArray(keys) ? keys : [keys]) objects.delete(k);
  },
};

const realEnv = process.env;
function setEnv(overrides: Record<string, unknown>) {
  const env = (globalThis as unknown as { process: { env: Record<string, unknown> } }).process.env;
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined) delete env[key];
    else env[key] = value;
  }
}

type FestCtx = { params: Promise<{ festivalId: string }> };
type Handler<C> = (req: Request, ctx: C) => Promise<Response>;
const festCtx = (festivalId = FEST): FestCtx => ({ params: Promise.resolve({ festivalId }) });
const photoCtx = (photoId: string) => ({ params: Promise.resolve({ photoId }) });
const fileCtx = (photoId: string, size: string) => ({ params: Promise.resolve({ photoId, size }) });

let LIST: Handler<FestCtx>;
let UPLOAD: Handler<FestCtx>;
let MINE: Handler<FestCtx>;
let REPORT: Handler<FestCtx>;
let DELETE_PHOTO: Handler<ReturnType<typeof photoCtx>>;
let IMAGE: Handler<ReturnType<typeof fileCtx>>;
let QUEUE: (req: Request) => Promise<Response>;
let REVIEW: Handler<ReturnType<typeof photoCtx>>;

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), "parkio-photos-"));
  db = path.join(dir, "api.db");
  for (const file of ["0003_festival_item_ratings.sql", "0006_festival_item_photos.sql"]) {
    execFileSync("bash", ["-c", `sqlite3 "${db}" < "${path.resolve("migrations", file)}"`], {
      stdio: "pipe",
    });
  }
  Object.defineProperty(globalThis.process, "env", {
    value: {} as Record<string, unknown>,
    writable: true,
    configurable: true,
  });
  LIST = (await import("@/app/api/festival-photos/[festivalId]/route")).GET as Handler<FestCtx>;
  UPLOAD = (await import("@/app/api/festival-photos/[festivalId]/route")).POST as Handler<FestCtx>;
  MINE = (await import("@/app/api/festival-photos/[festivalId]/me/route")).GET as Handler<FestCtx>;
  REPORT = (await import("@/app/api/festival-photos/[festivalId]/report/route")).POST as Handler<FestCtx>;
  DELETE_PHOTO = (await import("@/app/api/festival-photos/photo/[photoId]/route"))
    .DELETE as Handler<ReturnType<typeof photoCtx>>;
  IMAGE = (await import("@/app/api/festival-photos/photo/[photoId]/[size]/route"))
    .GET as Handler<ReturnType<typeof fileCtx>>;
  QUEUE = (await import("@/app/api/festival-photos/review/route")).GET;
  REVIEW = (await import("@/app/api/festival-photos/review/[photoId]/route"))
    .POST as Handler<ReturnType<typeof photoCtx>>;
});

afterAll(() => {
  Object.defineProperty(globalThis.process, "env", { value: realEnv, writable: true, configurable: true });
  rmSync(dir, { recursive: true, force: true });
});

beforeEach(() => {
  sql(
    "DELETE FROM festival_item_photos; DELETE FROM festival_photo_reports; " +
      "DELETE FROM festival_photo_bans; DELETE FROM festival_item_ratings;",
  );
  objects.clear();
  setEnv({
    DB: makeDb(),
    PHOTOS: bucket,
    RATINGS_IDENTITY_SECRET: SECRET,
    PHOTO_REVIEW_TOKEN: REVIEW_TOKEN,
    PHOTO_MODERATION_MODE: undefined,
  });
});

async function guest() {
  const { credential, raterId } = await issueNativeCredential(SECRET);
  return { auth: { authorization: `Bearer ${credential}` }, raterId };
}

function uploadRequest(
  auth: Record<string, string>,
  { itemId = ITEM, photo = jpeg(1600, 1200), thumb = jpeg(400, 300) } = {},
) {
  const form = new FormData();
  form.set("itemId", itemId);
  form.set("photo", new Blob([new Uint8Array(photo)], { type: "image/jpeg" }), "photo.jpg");
  form.set("thumb", new Blob([new Uint8Array(thumb)], { type: "image/jpeg" }), "thumb.jpg");
  return new Request(`${BASE}/${FEST}/`, { method: "POST", headers: auth, body: form });
}

async function upload(auth: Record<string, string>, opts = {}) {
  const res = await UPLOAD(uploadRequest(auth, opts), festCtx());
  return { res, body: (await res.json()) as { photo: { id: string; status: string } } };
}

const reviewer = { authorization: `Bearer ${REVIEW_TOKEN}` };
const review = (id: string, action: string) =>
  REVIEW(
    new Request(`${BASE}/review/${id}/`, {
      method: "POST",
      headers: { ...reviewer, "content-type": "application/json" },
      body: JSON.stringify({ action }),
    }),
    photoCtx(id),
  );
const report = (auth: Record<string, string>, photoId: string, reason = "inappropriate") =>
  REPORT(
    new Request(`${BASE}/${FEST}/report/`, {
      method: "POST",
      headers: { ...auth, "content-type": "application/json" },
      body: JSON.stringify({ photoId, reason }),
    }),
    festCtx(),
  );
const list = async () =>
  ((await (await LIST(new Request(`${BASE}/${FEST}/`), festCtx())).json()) as {
    photos: Record<string, Array<{ id: string; uploaderKey: string; rating: unknown }>>;
  }).photos;

// ── Upload ──────────────────────────────────────────────────────────────────

describe("sending a photo", () => {
  it("stores a stripped photo and thumbnail, waiting for review by default", async () => {
    const { auth } = await guest();
    const { res, body } = await upload(auth);
    expect(res.status).toBe(201);
    expect(isPhotoId(body.photo.id)).toBe(true);
    expect(body.photo.status).toBe("pending");
    const full = objects.get(`festival/${FEST}/${body.photo.id}/full.jpg`)!;
    const thumb = objects.get(`festival/${FEST}/${body.photo.id}/thumb.jpg`)!;
    expect(full && thumb).toBeTruthy();
    expect(contains(full, "GPS")).toBe(false);
    expect(contains(thumb, "GPS")).toBe(false);
    // Not shown to anyone else yet, and not served.
    expect(await list()).toEqual({});
    const img = await IMAGE(new Request(`${BASE}/photo/${body.photo.id}/full/`), fileCtx(body.photo.id, "full"));
    expect(img.status).toBe(404);
  });

  it("goes live at once in open mode", async () => {
    setEnv({ PHOTO_MODERATION_MODE: "open" });
    const { auth } = await guest();
    const { body } = await upload(auth);
    expect(body.photo.status).toBe("live");
    expect((await list())[ITEM].map((p) => p.id)).toEqual([body.photo.id]);
  });

  it("needs the app's credential, a known item and real JPEGs", async () => {
    const { auth } = await guest();
    const noAuth = await UPLOAD(uploadRequest({}), festCtx());
    expect(noAuth.status).toBe(401);
    const badCred = await UPLOAD(uploadRequest({ authorization: "Bearer v1.nope.nope" }), festCtx());
    expect(badCred.status).toBe(401);
    expect((await upload(auth, { itemId: "nope/nope" })).res.status).toBe(400);
    expect((await upload(auth, { photo: Uint8Array.from([1, 2, 3]) })).res.status).toBe(400);
    expect((await upload(auth, { thumb: jpeg(1600, 1200) })).res.status).toBe(400);
    const elsewhere = new Request(`https://evil.example/api/festival-photos/${FEST}/`, {
      method: "POST",
      headers: auth,
      body: new FormData(),
    });
    expect((await UPLOAD(elsewhere, festCtx())).status).toBe(403);
    expect(objects.size).toBe(0);
  });

  it("caps photos per guest per item", async () => {
    const { auth } = await guest();
    for (let i = 0; i < MAX_PHOTOS_PER_ITEM_PER_GUEST; i += 1) {
      expect((await upload(auth)).res.status).toBe(201);
    }
    expect((await upload(auth)).res.status).toBe(409);
  });

  it("answers 503, not an error page, when storage isn't set up", async () => {
    setEnv({ PHOTOS: undefined });
    const { auth } = await guest();
    expect((await upload(auth)).res.status).toBe(503);
  });
});

// ── Showing photos with the sender's rating ─────────────────────────────────

describe("live photos", () => {
  it("carry the sender's own shared rating of the item, and a stable sender key", async () => {
    setEnv({ PHOTO_MODERATION_MODE: "open" });
    const a = await guest();
    const b = await guest();
    sql(
      `INSERT INTO festival_item_ratings (festival_id, item_id, rater_id, overall, taste, created_at, updated_at)
       VALUES ('${FEST}', '${ITEM}', '${a.raterId}', 4.5, 5, 't', 't');`,
    );
    await upload(a.auth);
    await upload(b.auth);
    const photos = (await list())[ITEM];
    expect(photos).toHaveLength(2);
    const key = await uploaderKey(a.raterId, SECRET);
    const fromA = photos.find((p) => p.uploaderKey === key)!;
    const fromB = photos.find((p) => p.uploaderKey !== key)!;
    expect(fromA.rating).toEqual({ overall: 4.5, taste: 5, value: null, quality: null });
    expect(fromB.rating).toBeNull();
    // The key is not the rater id.
    expect(JSON.stringify(photos)).not.toContain(a.raterId);
  });

  it("serves live images with a cache header", async () => {
    setEnv({ PHOTO_MODERATION_MODE: "open" });
    const { auth } = await guest();
    const { body } = await upload(auth);
    const img = await IMAGE(new Request(`${BASE}/photo/${body.photo.id}/thumb/`), fileCtx(body.photo.id, "thumb"));
    expect(img.status).toBe(200);
    expect(img.headers.get("content-type")).toBe("image/jpeg");
    expect(img.headers.get("cache-control")).toBe("public, max-age=3600");
  });

  it("lists a guest's own photos with their status", async () => {
    const { auth } = await guest();
    const { body } = await upload(auth);
    const res = await MINE(new Request(`${BASE}/${FEST}/me/`, { headers: auth }), festCtx());
    const mine = (await res.json()) as { photos: Array<{ id: string; itemId: string; status: string }> };
    expect(mine.photos).toEqual([
      expect.objectContaining({ id: body.photo.id, itemId: ITEM, status: "pending" }),
    ]);
  });
});

// ── Reports, removal and review ─────────────────────────────────────────────

describe("reports and review", () => {
  it(`takes a live photo down after ${AUTO_HIDE_REPORTS} different guests report it`, async () => {
    setEnv({ PHOTO_MODERATION_MODE: "open" });
    const sender = await guest();
    const { body } = await upload(sender.auth);
    const r1 = await guest();
    const r2 = await guest();

    // The sender can't report their own photo.
    expect((await report(sender.auth, body.photo.id)).status).toBe(400);

    const first = (await (await report(r1.auth, body.photo.id)).json()) as { hidden: boolean };
    expect(first.hidden).toBe(false);
    // Reporting twice from one guest counts once.
    await report(r1.auth, body.photo.id);
    expect((await list())[ITEM]).toHaveLength(1);

    const second = (await (await report(r2.auth, body.photo.id, "not_this_item")).json()) as { hidden: boolean };
    expect(second.hidden).toBe(true);
    expect(await list()).toEqual({});

    // It is now in the reviewer's queue with both reasons.
    const queue = (await (await QUEUE(new Request(`${BASE}/review/`, { headers: reviewer }))).json()) as {
      photos: Array<{ id: string; status: string; reports: Array<{ reason: string }>; itemLabel: string }>;
    };
    expect(queue.photos).toHaveLength(1);
    expect(queue.photos[0].status).toBe("hidden");
    expect(queue.photos[0].reports.map((r) => r.reason).sort()).toEqual(["inappropriate", "not_this_item"]);
    expect(queue.photos[0].itemLabel).toContain("Reuben");
  });

  it("lets the reviewer approve, hide, delete and ban; nobody else", async () => {
    const sender = await guest();
    const one = (await upload(sender.auth)).body.photo.id;
    const two = (await upload(sender.auth, { itemId: "connections-cafe/cranberry-oatmeal-cookie" })).body.photo.id;

    // Without the token the review routes don't exist.
    expect((await QUEUE(new Request(`${BASE}/review/`))).status).toBe(404);
    const forged = await REVIEW(
      new Request(`${BASE}/review/${one}/`, {
        method: "POST",
        headers: { authorization: "Bearer wrong-token-wrong-token-wrong-token", "content-type": "application/json" },
        body: JSON.stringify({ action: "approve" }),
      }),
      photoCtx(one),
    );
    expect(forged.status).toBe(404);

    // The reviewer can see a waiting photo.
    const preview = await IMAGE(new Request(`${BASE}/photo/${one}/full/`, { headers: reviewer }), fileCtx(one, "full"));
    expect(preview.status).toBe(200);
    expect(preview.headers.get("cache-control")).toBe("no-store");

    expect((await review(one, "approve")).status).toBe(200);
    expect((await list())[ITEM].map((p) => p.id)).toEqual([one]);

    expect((await review(one, "hide")).status).toBe(200);
    expect(await list()).toEqual({});

    expect((await review(two, "delete")).status).toBe(200);
    expect(objects.has(`festival/${FEST}/${two}/full.jpg`)).toBe(false);

    expect((await review(one, "ban")).status).toBe(200);
    expect((await upload(sender.auth)).res.status).toBe(403);
  });

  it("lets a guest delete their own photo, files and all, and nobody else's", async () => {
    const owner = await guest();
    const other = await guest();
    const id = (await upload(owner.auth)).body.photo.id;
    const del = (auth: Record<string, string>) =>
      DELETE_PHOTO(new Request(`${BASE}/photo/${id}/`, { method: "DELETE", headers: auth }), photoCtx(id));

    expect((await del(other.auth)).status).toBe(404);
    expect(objects.size).toBe(2);
    expect((await del(owner.auth)).status).toBe(200);
    expect(objects.size).toBe(0);
    expect((await del(owner.auth)).status).toBe(404);
  });
});
