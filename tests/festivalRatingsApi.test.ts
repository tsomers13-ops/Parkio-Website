import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  FESTIVAL_OF_THE_HOLIDAYS_2026,
  festivalItemIds,
  isHalfStar,
  validateFestivalRatingPayload,
} from "@/lib/festivalRatings";
import { festivalMyRatingsUrl, festivalRatingsUrl } from "@/lib/festivalRatingsClient";
import { getGuidePost } from "@/lib/guide";
import { RATER_COOKIE_NAME } from "@/lib/ratingsIdentity";
import { issueNativeCredential } from "@/lib/ratingsNativeIdentity";

/**
 * Shared festival item ratings, run against a D1 double backed by REAL
 * sqlite3 executing the REAL migrations (0002, 0003, 0004), so the half-star
 * CHECK, the UNIQUE key and the UPSERT are exercised through the handlers.
 */

const SECRET = "test-identity-secret-not-real";
const FEST = FESTIVAL_OF_THE_HOLIDAYS_2026;
const ITEM = "seasons-eatings/reuben-croquettes";
const ITEM2 = "connections-cafe/cranberry-oatmeal-cookie";
const LATTE = "joffreys-coffee-and-tea-company/candy-cane-latte@near-disney-traders";
const ORIGIN = "https://parkio.info";

type Ctx = { params: Promise<{ festivalId: string }> };
type Handler = (req: Request, ctx: Ctx) => Promise<Response>;

let dir: string;
let db: string;
let GET: Handler;
let POST: Handler;
let ME: Handler;

const ctx = (festivalId = FEST): Ctx => ({ params: Promise.resolve({ festivalId }) });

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

/** Minimal D1 double: binds params then executes through sqlite3. */
function makeDb(failing = false) {
  return {
    prepare(query: string) {
      let bound: unknown[] = [];
      const stmt = {
        bind(...values: unknown[]) {
          bound = values;
          return stmt;
        },
        async first<T>(): Promise<T | null> {
          if (failing) throw new Error("d1 down");
          const out = run(query, bound);
          return out ? ((JSON.parse(out) as T[])[0] ?? null) : null;
        },
        async all<T>(): Promise<{ results: T[] }> {
          if (failing) throw new Error("d1 down");
          const out = run(query, bound);
          return { results: out ? (JSON.parse(out) as T[]) : [] };
        },
        async run() {
          if (failing) throw new Error("d1 down");
          run(query, bound);
        },
      };
      return stmt;
    },
  };
}

const realEnv = process.env;
function setEnv(overrides: Record<string, unknown>) {
  const env = (globalThis as unknown as { process: { env: Record<string, unknown> } }).process.env;
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined) delete env[key];
    else env[key] = value;
  }
}

const post = (body: unknown, headers: Record<string, string> = {}, festivalId = FEST) =>
  new Request(`https://parkio.info/api/festival-ratings/${festivalId}/`, {
    method: "POST",
    headers: { origin: ORIGIN, "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

const nativePost = (body: unknown, credential: string) =>
  new Request(`https://parkio.info/api/festival-ratings/${FEST}/`, {
    method: "POST",
    headers: { authorization: `Bearer ${credential}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  });

const get = (headers: Record<string, string> = {}, festivalId = FEST) =>
  new Request(`https://parkio.info/api/festival-ratings/${festivalId}/`, { headers });

function cookieFrom(res: Response): string {
  const raw = res.headers.get("set-cookie") ?? "";
  return raw.split(";")[0];
}

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), "parkio-festival-"));
  db = path.join(dir, "api.db");
  for (const file of [
    "0002_dining_ratings.sql",
    "0003_festival_item_ratings.sql",
    "0004_dining_ratings_half_stars.sql",
  ]) {
    execFileSync("bash", ["-c", `sqlite3 "${db}" < "${path.resolve("migrations", file)}"`], {
      stdio: "pipe",
    });
  }
  Object.defineProperty(globalThis.process, "env", {
    value: {} as Record<string, unknown>,
    writable: true,
    configurable: true,
  });
  setEnv({ DB: makeDb(), RATINGS_IDENTITY_SECRET: SECRET });
  const main = await import("@/app/api/festival-ratings/[festivalId]/route");
  const me = await import("@/app/api/festival-ratings/[festivalId]/me/route");
  GET = main.GET as Handler;
  POST = main.POST as Handler;
  ME = me.GET as Handler;
});

afterAll(() => {
  Object.defineProperty(globalThis.process, "env", {
    value: realEnv,
    writable: true,
    configurable: true,
  });
  rmSync(dir, { recursive: true, force: true });
});

beforeEach(() => {
  sql("DELETE FROM festival_item_ratings; DELETE FROM dining_ratings;");
  setEnv({ DB: makeDb(), RATINGS_IDENTITY_SECRET: SECRET });
});

describe("festival item registry", () => {
  it("accepts exactly the ids in the festival menu data, the ones the app saves under", () => {
    const data = JSON.parse(
      readFileSync("docs/festival-of-the-holidays-2026-menus.json", "utf8"),
    ) as { booths: Array<{ items: Array<{ id: string }> }> };
    const ids = data.booths.flatMap((b) => b.items.map((i) => i.id));
    expect(ids).toHaveLength(172);
    expect(new Set(festivalItemIds(FEST))).toEqual(new Set(ids));
    expect(festivalItemIds(FEST)).toContain(LATTE);
  });

  it("shares the half-star scale with restaurants: 1 to 5, nothing else", () => {
    for (const ok of [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5]) expect(isHalfStar(ok), String(ok)).toBe(true);
    for (const bad of [0, 0.5, 5.5, 4.25, 3.3, NaN, Infinity, "4", "4.5", true, null]) {
      expect(isHalfStar(bad), String(bad)).toBe(false);
    }
  });

  it("rejects unknown items, unknown keys, duplicates and oversized batches", () => {
    expect(validateFestivalRatingPayload(FEST, { itemId: "nope/nope", overall: 4 }).ok).toBe(false);
    expect(validateFestivalRatingPayload(FEST, { itemId: ITEM, overall: 4, review: "yum" }).ok).toBe(false);
    expect(validateFestivalRatingPayload(FEST, { itemId: ITEM, overall: 4, taste: 3.5, value: 2, quality: 5 }).ok).toBe(true);
    expect(validateFestivalRatingPayload(FEST, { itemId: ITEM, overall: 4, taste: 3.25 }).ok).toBe(false);
    expect(validateFestivalRatingPayload(FEST, { itemId: ITEM, overall: null, taste: 3 }).ok).toBe(false);
    expect(validateFestivalRatingPayload(FEST, { itemId: ITEM }).ok).toBe(false);
    expect(
      validateFestivalRatingPayload(FEST, {
        ratings: [
          { itemId: ITEM, overall: 4 },
          { itemId: ITEM, overall: 5 },
        ],
      }).ok,
    ).toBe(false);
    const many = festivalItemIds(FEST).slice(0, 21).map((itemId) => ({ itemId, overall: 3 }));
    expect(validateFestivalRatingPayload(FEST, { ratings: many }).ok).toBe(false);
    expect(validateFestivalRatingPayload(FEST, { ratings: many.slice(0, 20) }).ok).toBe(true);
  });

  it("builds trailing-slash URLs", () => {
    expect(festivalRatingsUrl(FEST)).toBe(`/api/festival-ratings/${FEST}/`);
    expect(festivalMyRatingsUrl(FEST)).toBe(`/api/festival-ratings/${FEST}/me/`);
  });
});

describe("the database itself", () => {
  const cases = (table: string, cols: string, vals: (v: string) => string) => (v: string) => () =>
    sql(`INSERT INTO ${table} (${cols}) VALUES (${vals(v)});`);

  it("takes half stars and refuses everything else, for festival items", () => {
    const insert = cases(
      "festival_item_ratings",
      "festival_id, item_id, rater_id, overall, taste, created_at, updated_at",
      (v) => `'f','i','r'||random(),${v},${v},'t','t'`,
    );
    for (const good of ["1", "4.5", "5", "2.5"]) expect(insert(good), good).not.toThrow();
    for (const bad of ["0.5", "5.5", "4.25", "'4.5'", "'4'", "NULL"]) expect(insert(bad), bad).toThrow();
  });

  it("takes half stars for restaurants after 0004, keeping old whole-star rows", () => {
    const insert = cases(
      "dining_ratings",
      "venue_key, rater_id, overall, quality, created_at, updated_at",
      (v) => `'ep-le-cellier','r'||random(),${v},${v},'t','t'`,
    );
    for (const good of ["1", "3.5", "5"]) expect(insert(good), good).not.toThrow();
    for (const bad of ["0.5", "5.5", "4.25", "'4.5'"]) expect(insert(bad), bad).toThrow();
  });

  it("0004 copies every restaurant rating across unchanged", () => {
    const tmp = mkdtempSync(path.join(tmpdir(), "parkio-0004-"));
    const file = path.join(tmp, "m.db");
    const q = (query: string) => execFileSync("sqlite3", [file, query], { encoding: "utf8" }).trim();
    execFileSync("bash", ["-c", `sqlite3 "${file}" < "${path.resolve("migrations/0002_dining_ratings.sql")}"`]);
    q(
      "INSERT INTO dining_ratings (venue_key, rater_id, overall, taste, value, quality, status, created_at, updated_at) VALUES " +
        "('ep-le-cellier','a',5,4,NULL,3,'active','2026-01-01T00:00:00Z','2026-01-02T00:00:00Z')," +
        "('ep-le-cellier','b',2,NULL,NULL,NULL,'hidden','2026-01-03T00:00:00Z','2026-01-03T00:00:00Z');",
    );
    const before = q("SELECT * FROM dining_ratings ORDER BY id;");
    execFileSync("bash", ["-c", `sqlite3 "${file}" < "${path.resolve("migrations/0004_dining_ratings_half_stars.sql")}"`]);
    expect(q("SELECT * FROM dining_ratings ORDER BY id;")).toBe(before);
    expect(q("SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='dining_ratings' AND name LIKE 'idx%';")).toBe(
      "idx_dining_ratings_venue_status",
    );
    // New rows keep counting up from the old ids.
    q("INSERT INTO dining_ratings (venue_key, rater_id, overall, created_at, updated_at) VALUES ('ep-le-cellier','c',4.5,'t','t');");
    expect(q("SELECT id FROM dining_ratings WHERE rater_id='c';")).toBe("3");
    rmSync(tmp, { recursive: true, force: true });
  });
});

describe("GET aggregates", () => {
  it("returns every item as a real zero before anyone rates", async () => {
    const res = await GET(get(), ctx());
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("s-maxage=60");
    const body = (await res.json()) as { ratings: Record<string, unknown> };
    expect(Object.keys(body.ratings)).toHaveLength(172);
    expect(body.ratings[ITEM]).toEqual({
      ratingCount: 0,
      overallAverage: null,
      tasteAverage: null,
      tasteCount: 0,
      valueAverage: null,
      valueCount: 0,
      qualityAverage: null,
      qualityCount: 0,
    });
  });

  it("404s an unknown festival", async () => {
    expect((await GET(get({}, "made-up-fest"), ctx("made-up-fest"))).status).toBe(404);
  });

  it("is 503, never a page of zeroes, when the database is down", async () => {
    setEnv({ DB: makeDb(true) });
    expect((await GET(get(), ctx())).status).toBe(503);
  });
});

describe("POST", () => {
  it("averages half stars across guests, one current rating each", async () => {
    const first = await POST(post({ itemId: ITEM, overall: 4.5, taste: 5, value: 3.5 }), ctx());
    expect(first.status).toBe(200);
    const cookie = cookieFrom(first);
    expect(cookie.startsWith(`${RATER_COOKIE_NAME}=`)).toBe(true);
    expect(await first.json()).toMatchObject({
      ratings: { [ITEM]: { overall: 4.5, taste: 5, value: 3.5, quality: null } },
      aggregates: { [ITEM]: { ratingCount: 1, overallAverage: 4.5, tasteCount: 1, valueAverage: 3.5 } },
    });

    // Same guest revises: still one rating.
    const revised = await POST(post({ itemId: ITEM, overall: 3.5 }, { cookie }), ctx());
    expect(revised.headers.get("set-cookie")).toBeNull();
    expect(await revised.json()).toMatchObject({
      aggregates: { [ITEM]: { ratingCount: 1, overallAverage: 3.5 } },
    });

    // A native guest joins the same community.
    const { credential } = await issueNativeCredential(SECRET);
    const native = await POST(nativePost({ itemId: ITEM, overall: 5, taste: 4 }, credential), ctx());
    expect(native.status).toBe(200);
    expect(native.headers.get("set-cookie")).toBeNull();

    const agg = (await (await GET(get(), ctx())).json()) as { ratings: Record<string, unknown> };
    // The revision dropped Taste and Value for the first guest, so only the
    // native guest's Taste counts.
    expect(agg.ratings[ITEM]).toEqual({
      ratingCount: 2,
      overallAverage: 4.25,
      tasteAverage: 4,
      tasteCount: 1,
      valueAverage: null,
      valueCount: 0,
      qualityAverage: null,
      qualityCount: 0,
    });
    expect(sql("SELECT overall FROM festival_item_ratings ORDER BY overall;")).toBe("3.5\n5");
  });

  it("takes a batch, and null takes a rating back", async () => {
    const { credential } = await issueNativeCredential(SECRET);
    const res = await POST(
      nativePost(
        {
          ratings: [
            { itemId: ITEM, overall: 4 },
            { itemId: ITEM2, overall: 2.5 },
            { itemId: LATTE, overall: 5 },
          ],
        },
        credential,
      ),
      ctx(),
    );
    expect(res.status).toBe(200);
    expect(sql("SELECT COUNT(*) FROM festival_item_ratings;")).toBe("3");

    const cleared = await POST(nativePost({ itemId: ITEM2, overall: null }, credential), ctx());
    expect(await cleared.json()).toMatchObject({
      ratings: { [ITEM2]: null },
      aggregates: { [ITEM2]: { ratingCount: 0, overallAverage: null } },
    });

    const mine = await ME(
      new Request(`https://parkio.info/api/festival-ratings/${FEST}/me/`, {
        headers: { authorization: `Bearer ${credential}` },
      }),
      ctx(),
    );
    expect(await mine.json()).toEqual({
      festivalId: FEST,
      ratings: {
        [ITEM]: { overall: 4, taste: null, value: null, quality: null },
        [LATTE]: { overall: 5, taste: null, value: null, quality: null },
      },
    });
  });

  it("refuses whole-request on any bad entry, and never touches restaurant ratings", async () => {
    const bad = await POST(post({ itemId: ITEM, overall: 4.25 }), ctx());
    expect(bad.status).toBe(400);
    const unknown = await POST(post({ itemId: "seasons-eatings/not-a-dish", overall: 4 }), ctx());
    expect(unknown.status).toBe(400);
    await POST(post({ itemId: ITEM, overall: 4 }), ctx());
    expect(sql("SELECT COUNT(*) FROM dining_ratings;")).toBe("0");
  });

  it("keeps the restaurant route's guards: host, origin, content type, credential", async () => {
    const offHost = new Request(`https://parkio.pages.dev/api/festival-ratings/${FEST}/`, {
      method: "POST",
      headers: { origin: "https://parkio.pages.dev", "content-type": "application/json" },
      body: JSON.stringify({ itemId: ITEM, overall: 4 }),
    });
    expect((await POST(offHost, ctx())).status).toBe(403);
    expect((await POST(post({ itemId: ITEM, overall: 4 }, { origin: "https://evil.example" }), ctx())).status).toBe(403);
    expect((await POST(post({ itemId: ITEM, overall: 4 }, { "content-type": "text/plain" }), ctx())).status).toBe(415);
    expect((await POST(nativePost({ itemId: ITEM, overall: 4 }, "v1.fake.fake"), ctx())).status).toBe(401);
    expect(sql("SELECT COUNT(*) FROM festival_item_ratings;")).toBe("0");
  });

  it("an unidentified /me read is empty and mints nothing", async () => {
    const res = await ME(new Request(`https://parkio.info/api/festival-ratings/${FEST}/me/`), ctx());
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(await res.json()).toEqual({ festivalId: FEST, ratings: {} });
  });
});

describe("festival food guide", () => {
  it("gives every booth item its festival id, so the site shows its shared rating", () => {
    const post = getGuidePost("epcot-holiday-food-and-drink")!;
    const menus = post.blocks.filter(
      (b): b is Extract<typeof b, { kind: "menu" }> => b.kind === "menu",
    );
    const items = menus.flatMap((m) => m.groups.flatMap((g) => g.items));
    expect(items).toHaveLength(168);
    for (const m of menus) expect(m.festivalId, m.title).toBe(FEST);
    const known = new Set(festivalItemIds(FEST));
    for (const item of items) expect(known.has(item.id!), item.name).toBe(true);
    expect(new Set(items.map((i) => i.id)).size).toBe(168);
  });
});
