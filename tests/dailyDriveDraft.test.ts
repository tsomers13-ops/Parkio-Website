import { describe, expect, it } from "vitest";
import crypto from "node:crypto";
import {
  buildAssertion,
  draftQuery,
  fetchDriveDraft as fetchDriveDraftJs,
  parseServiceAccount,
  pickDraftFile,
} from "../scripts/parkio-daily/fetchDriveDraft.mjs";

// The script is plain JS; a loose signature keeps the fake fetch and the
// result's two shapes simple to use here.
const fetchDriveDraft = fetchDriveDraftJs as unknown as (opts: {
  serviceAccountJson: string;
  folderId: string;
  etDate: string;
  fetchImpl: unknown;
}) => Promise<{ ok: boolean; text?: string; reason?: string }>;

const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const keyJson = JSON.stringify({ client_email: "reader@parkio.iam.gserviceaccount.com", private_key: pem });
const folderId = "1wKBSAMYy-n0Ew-1IDajGoea3G-c0Gs8-";
const etDate = "2026-12-04";

type Call = { url: string; init: Record<string, unknown> };

// A stand-in for Google's token endpoint and Drive API.
function fakeGoogle(opts: { files?: unknown[]; body?: string; tokenStatus?: number } = {}) {
  const calls: Call[] = [];
  const impl = async (url: URL | string, init: Record<string, unknown> = {}) => {
    const u = String(url);
    calls.push({ url: u, init });
    const json = (status: number, data: unknown) =>
      ({ ok: status < 400, status, json: async () => data, text: async () => JSON.stringify(data) }) as Response;
    if (u.startsWith("https://oauth2.googleapis.com/token")) {
      const status = opts.tokenStatus ?? 200;
      return json(status, status === 200 ? { access_token: "tok" } : {});
    }
    if (u.includes("alt=media")) {
      return { ok: true, status: 200, text: async () => opts.body ?? '{"date":"2026-12-04"}' } as Response;
    }
    return json(200, { files: opts.files ?? [] });
  };
  return { impl, calls };
}

describe("parseServiceAccount", () => {
  it("accepts a service account key and rejects anything else", () => {
    expect(parseServiceAccount(keyJson)?.clientEmail).toBe("reader@parkio.iam.gserviceaccount.com");
    expect(parseServiceAccount("")).toBeNull();
    expect(parseServiceAccount(undefined)).toBeNull();
    expect(parseServiceAccount("not json")).toBeNull();
    expect(parseServiceAccount('{"client_email":"x"}')).toBeNull();
  });
});

describe("buildAssertion", () => {
  it("signs a read-only Drive JWT that the public key verifies", () => {
    const jwt = buildAssertion({ clientEmail: "a@b", privateKey: pem }, 1_000);
    const [h, c, s] = jwt.split(".");
    const claims = JSON.parse(Buffer.from(c, "base64url").toString());
    expect(claims).toMatchObject({
      iss: "a@b",
      scope: "https://www.googleapis.com/auth/drive.readonly",
      aud: "https://oauth2.googleapis.com/token",
      iat: 1_000,
      exp: 1_600,
    });
    const ok = crypto.createVerify("RSA-SHA256").update(`${h}.${c}`).verify(publicKey, Buffer.from(s, "base64url"));
    expect(ok).toBe(true);
  });
});

describe("draftQuery", () => {
  it("asks only for today's file directly inside the folder", () => {
    expect(draftQuery(folderId, etDate)).toBe(
      `'${folderId}' in parents and name = 'parkio-daily-2026-12-04.json' and trashed = false`,
    );
  });
  it("refuses values that could change the query", () => {
    expect(() => draftQuery("x' or '1'='1", etDate)).toThrow();
    expect(() => draftQuery(folderId, "2026-12-04' or name contains '")).toThrow();
  });
});

describe("pickDraftFile", () => {
  it("takes the newest of duplicate uploads and skips oversized files", () => {
    const files = [
      { id: "old", size: "7337", modifiedTime: "2026-12-04T10:49:00Z" },
      { id: "huge", size: "900000", modifiedTime: "2026-12-04T10:55:00Z" },
      { id: "new", size: "7337", modifiedTime: "2026-12-04T10:50:00Z" },
    ];
    expect(pickDraftFile(files)?.id).toBe("new");
    expect(pickDraftFile([])).toBeNull();
  });
});

describe("fetchDriveDraft", () => {
  it("signs in, finds today's file and downloads it", async () => {
    const g = fakeGoogle({ files: [{ id: "f1", size: "20", modifiedTime: "2026-12-04T10:49:00Z" }] });
    const r = await fetchDriveDraft({ serviceAccountJson: keyJson, folderId, etDate, fetchImpl: g.impl });
    expect(r.ok).toBe(true);
    expect(r.text).toBe('{"date":"2026-12-04"}');
    expect(g.calls).toHaveLength(3);
    expect(g.calls[1].url).toContain(encodeURIComponent("parkio-daily-2026-12-04.json").replace(/%20/g, "+"));
    expect(g.calls[2].url).toBe("https://www.googleapis.com/drive/v3/files/f1?alt=media");
    expect((g.calls[2].init.headers as Record<string, string>).authorization).toBe("Bearer tok");
  });

  it("is a quiet no-op without a key, so the API fallback rules still apply", async () => {
    const g = fakeGoogle();
    const r = await fetchDriveDraft({ serviceAccountJson: "", folderId, etDate, fetchImpl: g.impl });
    expect(r.ok).toBe(false);
    expect(g.calls).toHaveLength(0);
  });

  it("reports no draft when today's file isn't there", async () => {
    const g = fakeGoogle({ files: [] });
    const r = await fetchDriveDraft({ serviceAccountJson: keyJson, folderId, etDate, fetchImpl: g.impl });
    expect(r).toMatchObject({ ok: false, reason: expect.stringMatching(/no parkio-daily-2026-12-04\.json/) });
  });

  it("reports a refused sign-in without throwing", async () => {
    const g = fakeGoogle({ tokenStatus: 401 });
    const r = await fetchDriveDraft({ serviceAccountJson: keyJson, folderId, etDate, fetchImpl: g.impl });
    expect(r).toMatchObject({ ok: false, reason: expect.stringMatching(/sign-in refused/) });
  });

  it("refuses a download over the draft size cap", async () => {
    const g = fakeGoogle({
      files: [{ id: "f1", modifiedTime: "2026-12-04T10:49:00Z" }],
      body: "x".repeat(200_001),
    });
    const r = await fetchDriveDraft({ serviceAccountJson: keyJson, folderId, etDate, fetchImpl: g.impl });
    expect(r).toMatchObject({ ok: false, reason: expect.stringMatching(/too large/) });
  });
});
