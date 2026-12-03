#!/usr/bin/env node
/**
 * fetchDriveDraft.mjs: read today's routine draft straight from Google Drive.
 *
 * The 5:45 AM ET morning routine (Tom's Claude plan, no API cost) researches
 * and fact-checks the day's issue, then uploads it to the Drive folder
 * "Parkio Daily drafts" as parkio-daily-YYYY-MM-DD.json. The routine cannot
 * push to this repository, so until now another Claude session had to copy
 * the file onto a claude/ branch before the 6:45 AM run. On Dec 3, 2026 that
 * hand-off didn't happen and the paid API writer published instead.
 *
 * This script removes the hand-off: the publish run itself signs in to Drive
 * as a read-only service account (one the folder is shared with) and
 * downloads today's file. It only ever reads, and only from that one folder.
 *
 * It never fails the run. Any problem (no secret, no file, Drive down) is
 * printed and the script exits 0 with no output path; build.mjs then decides
 * between the API writer and stopping, exactly as with no draft at all. The
 * draft itself is checked again by build.mjs (checkRoutineDraft) before use.
 *
 * Env:
 *   GDRIVE_SERVICE_ACCOUNT_JSON  service account key (JSON). Unset = skip.
 *   GDRIVE_DRAFTS_FOLDER_ID      Drive folder that holds the drafts.
 *   PARKIO_DAILY_DRAFT_OUT       where to write the draft.
 *   GITHUB_OUTPUT                set by Actions; receives path=<file>.
 */

import crypto from "node:crypto";
import fs from "node:fs";

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const DRIVE_FILES = "https://www.googleapis.com/drive/v3/files";
const SCOPE = "https://www.googleapis.com/auth/drive.readonly";
const MAX_BYTES = 200_000; // same cap build.mjs applies to a draft
const FOLDER_ID_RE = /^[A-Za-z0-9_-]{10,100}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const b64url = (buf) =>
  Buffer.from(buf).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");

/** Parse and sanity-check the service account key. Returns null if unusable. */
export function parseServiceAccount(raw) {
  if (!raw || typeof raw !== "string") return null;
  let key;
  try {
    key = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!key || typeof key.client_email !== "string" || typeof key.private_key !== "string") return null;
  return { clientEmail: key.client_email, privateKey: key.private_key };
}

/** A signed JWT the token endpoint swaps for a short-lived read-only token. */
export function buildAssertion({ clientEmail, privateKey }, nowSeconds = Math.floor(Date.now() / 1000)) {
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(
    JSON.stringify({ iss: clientEmail, scope: SCOPE, aud: TOKEN_URL, iat: nowSeconds, exp: nowSeconds + 600 }),
  );
  const signature = crypto.createSign("RSA-SHA256").update(`${header}.${claims}`).sign(privateKey);
  return `${header}.${claims}.${b64url(signature)}`;
}

/** Drive search for today's file, directly inside the drafts folder. */
export function draftQuery(folderId, etDate) {
  if (!FOLDER_ID_RE.test(folderId)) throw new Error("bad folder id");
  if (!DATE_RE.test(etDate)) throw new Error("bad date");
  return `'${folderId}' in parents and name = 'parkio-daily-${etDate}.json' and trashed = false`;
}

/**
 * Pick the file to use. The routine has uploaded the same day twice before
 * (Dec 2), so take the most recently modified one that isn't too large.
 */
export function pickDraftFile(files) {
  const usable = (files || [])
    .filter((f) => f && typeof f.id === "string" && !(Number(f.size) > MAX_BYTES))
    .sort((a, b) => String(b.modifiedTime).localeCompare(String(a.modifiedTime)));
  return usable[0] || null;
}

async function fetchWithRetry(fetchImpl, url, init, tries = 3) {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(20_000) });
      if (res.status >= 500 || res.status === 429) throw new Error(`HTTP ${res.status}`);
      return res;
    } catch (err) {
      lastErr = err;
      if (i < tries - 1) await new Promise((r) => setTimeout(r, 2000 * (i + 1)));
    }
  }
  throw lastErr;
}

/**
 * Download today's draft. Resolves to { ok: true, file, text } or
 * { ok: false, reason }. Never throws.
 */
export async function fetchDriveDraft({ serviceAccountJson, folderId, etDate, fetchImpl = fetch }) {
  try {
    const account = parseServiceAccount(serviceAccountJson);
    if (!account) return { ok: false, reason: "no usable Drive service account key (secret unset or not JSON)" };

    const tokenRes = await fetchWithRetry(fetchImpl, TOKEN_URL, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion: buildAssertion(account),
      }).toString(),
    });
    if (!tokenRes.ok) return { ok: false, reason: `Drive sign-in refused (HTTP ${tokenRes.status})` };
    const token = (await tokenRes.json())?.access_token;
    if (!token) return { ok: false, reason: "Drive sign-in returned no token" };
    const auth = { authorization: `Bearer ${token}` };

    const listUrl = new URL(DRIVE_FILES);
    listUrl.searchParams.set("q", draftQuery(folderId, etDate));
    listUrl.searchParams.set("orderBy", "modifiedTime desc");
    listUrl.searchParams.set("pageSize", "10");
    listUrl.searchParams.set("fields", "files(id,name,size,modifiedTime)");
    const listRes = await fetchWithRetry(fetchImpl, listUrl, { headers: auth });
    if (!listRes.ok) return { ok: false, reason: `Drive search failed (HTTP ${listRes.status})` };
    const file = pickDraftFile((await listRes.json())?.files);
    if (!file) return { ok: false, reason: `no parkio-daily-${etDate}.json in the Drive folder` };

    const dlUrl = new URL(`${DRIVE_FILES}/${encodeURIComponent(file.id)}`);
    dlUrl.searchParams.set("alt", "media");
    const dlRes = await fetchWithRetry(fetchImpl, dlUrl, { headers: auth });
    if (!dlRes.ok) return { ok: false, reason: `Drive download failed (HTTP ${dlRes.status})` };
    const text = await dlRes.text();
    if (Buffer.byteLength(text, "utf8") > MAX_BYTES) return { ok: false, reason: "Drive draft is too large" };
    return { ok: true, file, text };
  } catch (err) {
    return { ok: false, reason: `Drive fetch error (${err?.message || err})` };
  }
}

async function main() {
  const etDate = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());
  const out = process.env.PARKIO_DAILY_DRAFT_OUT;
  const result = await fetchDriveDraft({
    serviceAccountJson: process.env.GDRIVE_SERVICE_ACCOUNT_JSON,
    folderId: process.env.GDRIVE_DRAFTS_FOLDER_ID || "",
    etDate,
  });
  if (!result.ok || !out) {
    console.log(`No routine draft from Drive for ${etDate}: ${result.ok ? "no output path" : result.reason}.`);
    return;
  }
  fs.writeFileSync(out, result.text);
  console.log(
    `Found routine draft parkio-daily-${etDate}.json in Drive (file ${result.file.id}, modified ${result.file.modifiedTime}).`,
  );
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `path=${out}\n`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    // Belt and braces: never fail the run from here.
    console.log(`No routine draft from Drive: ${err?.message || err}.`);
  });
}
