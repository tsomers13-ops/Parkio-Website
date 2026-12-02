import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { RIDE_KEY_PATTERN, RIDE_RATING_KEYS, rideKeys } from "@/lib/rideRatingKeys";
import { validateRideRatingPayload } from "@/lib/rideRatings";
import { RATER_COOKIE_NAME } from "@/lib/ratingsIdentity";
import { issueNativeCredential } from "@/lib/ratingsNativeIdentity";

/**
 * Shared ride ratings, run against a D1 double backed by REAL sqlite3
 * executing the REAL migration (0005), so the half-star CHECK, the UNIQUE key
 * and the UPSERT are exercised through the handlers.
 */

const SECRET = "test-identity-secret-not-real";
const SPACE = "mk-space-mountain";
const PHILHAR = "mk-philharmagic";
const RISE = "hs-rise";
const ORIGIN = "https://parkio.info";

type Handler = (req: Request) => Promise<Response>;

let dir: string;
let db: string;
let GET: () => Promise<Response>;
let POST: Handler;
let ME: Handler;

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

const URL_BASE = "https://parkio.info/api/ride-ratings/";

const post = (body: unknown, headers: Record<string, string> = {}) =>
  new Request(URL_BASE, {
    method: "POST",
    headers: { origin: ORIGIN, "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

const nativePost = (body: unknown, credential: string) =>
  new Request(URL_BASE, {
    method: "POST",
    headers: { authorization: `Bearer ${credential}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  });

const me = (headers: Record<string, string> = {}) => new Request(`${URL_BASE}me/`, { headers });

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), "parkio-rides-"));
  db = path.join(dir, "api.db");
  execFileSync("bash", ["-c", `sqlite3 "${db}" < "${path.resolve("migrations/0005_ride_ratings.sql")}"`], {
    stdio: "pipe",
  });
  Object.defineProperty(globalThis.process, "env", {
    value: {} as Record<string, unknown>,
    writable: true,
    configurable: true,
  });
  setEnv({ DB: makeDb(), RATINGS_IDENTITY_SECRET: SECRET });
  const main = await import("@/app/api/ride-ratings/route");
  const mine = await import("@/app/api/ride-ratings/me/route");
  GET = main.GET as () => Promise<Response>;
  POST = main.POST as Handler;
  ME = mine.GET as Handler;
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
  sql("DELETE FROM ride_ratings;");
  setEnv({ DB: makeDb(), RATINGS_IDENTITY_SECRET: SECRET });
});

describe("ride key registry", () => {
  it("maps app stableIDs to unique, well-formed, park-prefixed keys", () => {
    const entries = Object.entries(RIDE_RATING_KEYS);
    expect(entries.length).toBeGreaterThanOrEqual(146);
    expect(new Set(entries.map(([, k]) => k)).size).toBe(entries.length);
    const prefix: Record<string, string> = {
      "Magic Kingdom": "mk-",
      EPCOT: "ep-",
      "Hollywood Studios": "hs-",
      "Animal Kingdom": "ak-",
      Disneyland: "dl-",
      "Disney California Adventure": "dca-",
    };
    for (const [stableId, key] of entries) {
      const parts = stableId.split("|");
      expect(parts, stableId).toHaveLength(3);
      expect(RIDE_KEY_PATTERN.test(key), key).toBe(true);
      expect(key.startsWith(prefix[parts[0]]), `${stableId} -> ${key}`).toBe(true);
      expect(stableId.includes('"') || stableId.includes("\\"), stableId).toBe(false);
    }
  });

  it("includes PhilharMagic and the shows the audit adds", () => {
    expect(RIDE_RATING_KEYS["Magic Kingdom|Fantasyland|Mickey's PhilharMagic"]).toBe(PHILHAR);
    for (const name of [
      "Magic Kingdom|Adventureland|Swiss Family Treehouse",
      "Magic Kingdom|Fantasyland|Enchanted Tales with Belle",
      "Magic Kingdom|Main Street, U.S.A.|Happily Ever After",
    ]) {
      expect(RIDE_RATING_KEYS[name], name).toBeDefined();
    }
  });

  it("validates one change or a batch, failing closed", () => {
    expect(validateRideRatingPayload({ rideKey: SPACE, overall: 4.5 }).ok).toBe(true);
    expect(validateRideRatingPayload({ rideKey: SPACE, overall: null }).ok).toBe(true);
    expect(validateRideRatingPayload({ rideKey: "mk-nope", overall: 4 }).ok).toBe(false);
    expect(validateRideRatingPayload({ rideKey: SPACE, overall: 4.25 }).ok).toBe(false);
    expect(validateRideRatingPayload({ rideKey: SPACE, overall: 4, taste: 3 }).ok).toBe(false);
    expect(validateRideRatingPayload({ rideKey: SPACE }).ok).toBe(false);
    expect(validateRideRatingPayload({ rideKey: SPACE, overall: "4" }).ok).toBe(false);
    expect(
      validateRideRatingPayload({
        ratings: [
          { rideKey: SPACE, overall: 4 },
          { rideKey: SPACE, overall: 5 },
        ],
      }).ok,
    ).toBe(false);
    const many = rideKeys()
      .slice(0, 21)
      .map((rideKey) => ({ rideKey, overall: 3 }));
    expect(validateRideRatingPayload({ ratings: many }).ok).toBe(false);
    expect(validateRideRatingPayload({ ratings: many.slice(0, 20) }).ok).toBe(true);
  });
});

describe("the database itself", () => {
  it("takes half stars and refuses everything else", () => {
    const insert = (v: string) => () =>
      sql(
        `INSERT INTO ride_ratings (ride_key, rater_id, overall, created_at, updated_at) VALUES ('mk-x','r'||random(),${v},'t','t');`,
      );
    for (const good of ["1", "4.5", "5", "2.5"]) expect(insert(good), good).not.toThrow();
    for (const bad of ["0.5", "5.5", "4.25", "'4.5'", "'4'", "NULL"]) expect(insert(bad), bad).toThrow();
  });

  it("allows one current rating per guest per ride", () => {
    sql("INSERT INTO ride_ratings (ride_key, rater_id, overall, created_at, updated_at) VALUES ('mk-x','r',4,'t','t');");
    expect(() =>
      sql("INSERT INTO ride_ratings (ride_key, rater_id, overall, created_at, updated_at) VALUES ('mk-x','r',5,'t','t');"),
    ).toThrow();
  });
});

describe("/api/ride-ratings/", () => {
  it("reports every ride, unrated ones as a real zero, never 0.0", async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ratings: Record<string, unknown> };
    expect(Object.keys(body.ratings).sort()).toEqual(rideKeys());
    expect(body.ratings[SPACE]).toEqual({ ratingCount: 0, overallAverage: null });
  });

  it("is unavailable, not zero, when the database fails", async () => {
    setEnv({ DB: makeDb(true) });
    expect((await GET()).status).toBe(503);
    setEnv({ DB: undefined });
    expect((await GET()).status).toBe(503);
  });

  it("averages across guests and revises rather than stacks", async () => {
    const a = await issueNativeCredential(SECRET);
    const b = await issueNativeCredential(SECRET);
    await POST(nativePost({ rideKey: SPACE, overall: 5 }, a.credential));
    await POST(nativePost({ rideKey: SPACE, overall: 3 }, a.credential));
    const res = await POST(nativePost({ rideKey: SPACE, overall: 4.5 }, b.credential));
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(await res.json()).toMatchObject({
      ratings: { [SPACE]: { overall: 4.5 } },
      aggregates: { [SPACE]: { ratingCount: 2, overallAverage: 3.75 } },
    });
    expect(sql("SELECT COUNT(*) FROM ride_ratings;")).toBe("2");
  });

  it("mints a cookie for a first web rating and reads it back on /me", async () => {
    const res = await POST(post({ rideKey: RISE, overall: 5 }));
    expect(res.status).toBe(200);
    const cookie = (res.headers.get("set-cookie") ?? "").split(";")[0];
    expect(cookie.startsWith(`${RATER_COOKIE_NAME}=`)).toBe(true);
    const mine = await ME(me({ cookie }));
    const body = (await mine.json()) as { ratings: Record<string, { overall: number; updatedAt: string }> };
    expect(Object.keys(body.ratings)).toEqual([RISE]);
    expect(body.ratings[RISE].overall).toBe(5);
    expect(typeof body.ratings[RISE].updatedAt).toBe("string");
  });

  it("takes a batch, and null takes a rating back", async () => {
    const { credential } = await issueNativeCredential(SECRET);
    const res = await POST(
      nativePost(
        {
          ratings: [
            { rideKey: SPACE, overall: 4 },
            { rideKey: PHILHAR, overall: 3.5 },
            { rideKey: RISE, overall: 5 },
          ],
        },
        credential,
      ),
    );
    expect(res.status).toBe(200);
    expect(sql("SELECT COUNT(*) FROM ride_ratings;")).toBe("3");

    const cleared = await POST(nativePost({ rideKey: PHILHAR, overall: null }, credential));
    expect(await cleared.json()).toEqual({
      ratings: { [PHILHAR]: null },
      aggregates: { [PHILHAR]: { ratingCount: 0, overallAverage: null } },
    });

    const mine = await ME(me({ authorization: `Bearer ${credential}` }));
    const body = (await mine.json()) as { ratings: Record<string, { overall: number }> };
    expect(Object.keys(body.ratings).sort()).toEqual([RISE, SPACE].sort());
    expect(body.ratings[SPACE].overall).toBe(4);
  });

  it("refuses the whole request on any bad entry", async () => {
    expect((await POST(post({ rideKey: SPACE, overall: 4.25 }))).status).toBe(400);
    expect((await POST(post({ rideKey: "mk-not-a-ride", overall: 4 }))).status).toBe(400);
    expect(
      (await POST(post({ ratings: [{ rideKey: SPACE, overall: 4 }, { rideKey: RISE, overall: 9 }] }))).status,
    ).toBe(400);
    expect((await POST(post("{not json"))).status).toBe(400);
    expect(sql("SELECT COUNT(*) FROM ride_ratings;")).toBe("0");
  });

  it("keeps the restaurant route's guards: host, origin, content type, credential", async () => {
    const offHost = new Request("https://parkio.pages.dev/api/ride-ratings/", {
      method: "POST",
      headers: { origin: "https://parkio.pages.dev", "content-type": "application/json" },
      body: JSON.stringify({ rideKey: SPACE, overall: 4 }),
    });
    expect((await POST(offHost)).status).toBe(403);
    expect((await POST(post({ rideKey: SPACE, overall: 4 }, { origin: "https://evil.example" }))).status).toBe(403);
    expect((await POST(post({ rideKey: SPACE, overall: 4 }, { "content-type": "text/plain" }))).status).toBe(415);
    expect((await POST(nativePost({ rideKey: SPACE, overall: 4 }, "v1.fake.fake"))).status).toBe(401);
    expect((await ME(me({ authorization: "Bearer v1.fake.fake" }))).status).toBe(401);
    expect(sql("SELECT COUNT(*) FROM ride_ratings;")).toBe("0");
  });

  it("fails a write it cannot save instead of reporting success", async () => {
    const { credential } = await issueNativeCredential(SECRET);
    setEnv({ DB: makeDb(true) });
    expect((await POST(nativePost({ rideKey: SPACE, overall: 4 }, credential))).status).toBe(503);
  });

  it("an unidentified /me read is empty and mints nothing", async () => {
    const res = await ME(me());
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(await res.json()).toEqual({ ratings: {} });
  });
});
