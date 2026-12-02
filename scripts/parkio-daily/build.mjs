#!/usr/bin/env node
/**
 * Parkio Daily — build script
 * ===========================
 *
 * Runs once a day via GitHub Actions (.github/workflows/parkio-daily.yml).
 * Replaces the previous n8n workflow node-for-node, with the same retry,
 * fallback, and JSON-validation behavior — see `n8n/parkio-daily.json`
 * for the archived source-of-truth recipe.
 *
 * Pipeline (all sequential except where noted):
 *
 *   1.  Fetch Disney Parks Blog RSS (raw XML, text)
 *   2.  Fetch 5 additional Disney sources in parallel (WDWNT, AllEars,
 *       Disney Food Blog, Disney Tourist Blog, Inside the Magic) —
 *       failures per source are isolated
 *   3.  Fetch themeparks.wiki destinations summary
 *   4.  Fetch YouTube broad search (last 48h, 50 results)
 *   5.  Fetch 2 featured-channel searches (PagingMrMorrow,
 *       WrightDownMainStreet — last 7 days, 5 results each)
 *   6.  Merge + dedupe YouTube IDs (cap 50, featured-first priority)
 *   7.  Fetch YouTube video stats (videos.list, snippet+statistics)
 *   8.  Rank into the daily Top 10 (featured guaranteed; rest by views)
 *   9.  Build the Claude prompt (long template literal — see PROMPT())
 *  10.  Call Claude (claude-sonnet-4-5) with retry: 3 attempts, 30s
 *       between, 120s per-call timeout. Non-2xx and timeouts are
 *       retried; only after all attempts fail do we drop to fallback.
 *  11.  Validate + normalize Claude's JSON; on parse failure or
 *       schema violation, drop to fallback content
 *  12.  Write the JSON to content/guide/daily/{slug}.json
 *  13.  Log token usage + estimated cost for the run
 *
 * The GitHub Action that wraps this script handles the actual
 * `git commit + push` — no GitHub API call needed.
 *
 * Required environment variables:
 *   ANTHROPIC_API_KEY   — Anthropic console key (Repo Secret); only
 *                         needed when no routine draft is used
 *   YOUTUBE_API_KEY     — YouTube Data API v3 key  (Repo Secret)
 *
 * Optional:
 *   PARKIO_DAILY_DRAFT_PATH   — today's routine draft (JSON). When it is
 *                               valid, steps 1-3 and 9-10 are skipped and
 *                               no API call is made.
 *   PARKIO_DAILY_API_FALLBACK — "off" stops the run when there is no
 *                               usable draft, instead of calling the API.
 *
 * Run locally:
 *   ANTHROPIC_API_KEY=… YOUTUBE_API_KEY=… node scripts/parkio-daily/build.mjs
 */

import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/* ──────────────────────────────────────────────────────────────
 * Tunables — keep mirrored with n8n/parkio-daily.json on changes
 * ────────────────────────────────────────────────────────────── */

const MODEL = "claude-sonnet-5-5";
// Sonnet 5.5 thinks before it answers (adaptive thinking is always on),
// so the cap must cover thinking + the JSON. Effort "medium" keeps the
// thinking short on what is mostly a writing task.
const MAX_TOKENS = 16000;
const EFFORT = "medium";
// On a safety refusal, the API re-runs the request on a fallback model
// inside the same call instead of returning nothing.
const FALLBACK_BETA = "server-side-fallback-2026-07-01";

const CLAUDE_RETRIES = 3;
const CLAUDE_WAIT_MS = 30_000;
const CLAUDE_TIMEOUT_MS = 300_000;

const SOURCE_TIMEOUT_MS = 30_000;
const PARKS_TIMEOUT_MS = 60_000;
const YOUTUBE_TIMEOUT_MS = 30_000;

/* Anthropic public pricing (per 1M tokens) — used for the per-run
 * cost log. Update if Anthropic changes pricing.                    */
const PRICE_INPUT_PER_M = 2.0;
const PRICE_OUTPUT_PER_M = 10.0;

/* How much of each article the writer sees. The old 300-character cap
 * cut most stories off before their dates and details, and the model
 * filled the gaps itself — the main source of wrong facts. */
const EXCERPT_CHARS = 2500;

/* Routine draft checks. Declared up here, not beside the helpers, because
 * main() starts at import time and reads them before its first await. */
const DRAFT_SECTIONS = ["breaking", "bignews", "topstories", "icymi", "spotlight"];
const DRAFT_MAX_BYTES = 200_000;
/* Earliest ET time the API writer may stand in for a missing draft. The
 * routine runs at 5:45 AM ET and the scheduler dispatches at 6:45. */
const API_NOT_BEFORE_ET = "06:40";
const INSIGHT_CATEGORIES = ["crowd-impact", "timing-advantage", "opportunity", "avoid-risk"];

const PARKIO_USER_AGENT =
  "Mozilla/5.0 (compatible; ParkioBot/1.0; +https://parkio.info)";

/* ──────────────────────────────────────────────────────────────
 * Entry point — only runs main() when invoked as a script, NOT on
 * import. Lets unit tests pull helpers out of this file without
 * firing the whole pipeline.
 * ────────────────────────────────────────────────────────────── */

const isMain =
  process.argv[1] && import.meta.url === pathToHref(process.argv[1]);
if (isMain) {
  main().catch((err) => {
    console.error("[parkio-daily] FATAL:", err?.stack || err?.message || err);
    process.exit(1);
  });
}

function pathToHref(p) {
  try {
    return new URL("file://" + path.resolve(p)).href;
  } catch {
    return "";
  }
}

/**
 * Minimal runtime check against the DailyPost schema (lib/guideDaily.ts)
 * — mirrors exactly that interface's non-optional fields (slug, title,
 * date, teaser). Used only to decide whether an already-existing file is
 * safe to REUSE as-is (idempotent skip) or must fail closed instead of
 * silently being treated as valid. Not a full schema validator — the
 * app's own getDailyPost() already tolerates missing optional fields by
 * design; this exists to catch a truncated/corrupt/incomplete write, not
 * to re-litigate what's optional.
 */
function isValidExistingDailyPost(candidate) {
  if (!candidate || typeof candidate !== "object") return false;
  for (const field of ["slug", "title", "date", "teaser"]) {
    if (typeof candidate[field] !== "string" || candidate[field].trim() === "") return false;
  }
  return true;
}

// Export the deterministic helpers so a future test file (or an
// ad-hoc node -e) can exercise them without hitting the network.
export {
  todaysSlugAndDate,
  weekdayForIssueDate,
  buildCalendar,
  mergeYouTubeIds,
  rankTop10,
  parseFeedItems,
  formatFeedItems,
  stitchAdditionalSources,
  buildPrompt,
  buildPost,
  inferParkSlug,
  finalText,
  isValidExistingDailyPost,
  checkRoutineDraft,
  loadRoutineDraft,
  composeDraftPost,
  apiFallbackEnabled,
  videoSummary,
  tooEarlyForApi,
};

async function main() {
  const { etDate, slug, niceDate } = todaysSlugAndDate();
  console.log(`[parkio-daily] Building briefing for ${etDate} (slug: ${slug})`);

  // Idempotency: a re-dispatch on a day whose briefing already exists
  // (e.g. a prior run's build succeeded but publish failed downstream,
  // as happened the first time this ran against the new deploy-lock
  // workflow) must NOT call Claude again — the output isn't
  // deterministic, so doing so would silently replace today's already-
  // committed briefing with a different one on every re-run, which is
  // exactly the "duplicate/conflicting content" outcome this guards
  // against. The caller workflow (parkio-daily.yml) is responsible for
  // still offering this already-written file to publish even when
  // nothing new was generated — see its "Commit the new briefing" step.
  const outPath = path.join("content", "guide", "daily", `${slug}.json`);
  if (existsSync(outPath)) {
    let existing;
    try {
      existing = JSON.parse(readFileSync(outPath, "utf8"));
    } catch (err) {
      console.error(
        `[parkio-daily] FATAL: ${outPath} already exists but is not valid JSON (${err.message}). Refusing to treat it as reusable, and refusing to overwrite it automatically — fix or remove it manually, then re-run.`,
      );
      process.exit(1);
    }
    if (!isValidExistingDailyPost(existing)) {
      console.error(
        `[parkio-daily] FATAL: ${outPath} already exists but is missing required DailyPost fields (slug/title/date/teaser — see lib/guideDaily.ts). Refusing to treat it as reusable, and refusing to overwrite it automatically — fix or remove it manually, then re-run.`,
      );
      process.exit(1);
    }
    console.log(`[parkio-daily] ${outPath} already exists and is valid — skipping generation (idempotent no-op).`);
    writeStepOutput("mode", "existing");
    return;
  }

  // ── Writer choice ───────────────────────────────────────────
  // A draft written and fact-checked by the morning routine (Tom's
  // Claude plan, no API cost) is used when the workflow found one for
  // today. Otherwise the old API writer runs, unless
  // PARKIO_DAILY_API_FALLBACK is "off", in which case the run stops
  // here so nothing half-made publishes. See docs/PARKIO-DAILY-ROUTINE.md.
  const draftPath = process.env.PARKIO_DAILY_DRAFT_PATH || "";
  const draft = draftPath
    ? loadRoutineDraft(draftPath, { etDate, slug })
    : { ok: false, reason: "no draft found for today" };
  const apiFallback = apiFallbackEnabled(process.env.PARKIO_DAILY_API_FALLBACK);
  if (draft.ok) {
    console.log(`[parkio-daily] Writer: routine draft (${draftPath}) — no API call.`);
    requireEnv(["YOUTUBE_API_KEY"]);
    await buildFromDraft({ draft: draft.post, etDate, slug, niceDate, outPath });
    writeStepOutput("mode", "draft");
    return;
  }
  console.warn(`[parkio-daily] Routine draft not used: ${draft.reason}`);
  if (!apiFallback) {
    console.error(
      "[parkio-daily] FATAL: no usable routine draft and PARKIO_DAILY_API_FALLBACK is off — nothing written, nothing will publish.",
    );
    process.exit(1);
  }
  // The API writer is only the fallback for a morning when the routine's
  // draft didn't come. Before the 6:45 AM ET run there may simply be no
  // draft YET: on Dec 2, 2026 GitHub ran the previous day's backup cron
  // 21.5 hours late, at 3:30 AM ET, and the API wrote and published the
  // issue before the 5:45 AM routine had run. So an early run with no
  // draft writes nothing and leaves the day to the 6:45 AM run.
  const notBefore = process.env.PARKIO_DAILY_API_NOT_BEFORE || API_NOT_BEFORE_ET;
  if (tooEarlyForApi(new Date(), notBefore)) {
    console.log(
      `[parkio-daily] Writer: none yet — it is before ${notBefore} ET, so the routine's draft may still come. Nothing written; the 6:45 AM run will write today's issue.`,
    );
    writeStepOutput("mode", "waiting");
    return;
  }
  console.log("[parkio-daily] Writer: API (fallback).");
  requireEnv(["ANTHROPIC_API_KEY", "YOUTUBE_API_KEY"]);
  writeStepOutput("mode", "api");

  // ── Sources ─────────────────────────────────────────────────
  const [parksBlogRss, additionalSources, parksDestinations] =
    await Promise.all([
      fetchParksBlogRss(),
      fetchAdditionalSources(),
      fetchThemeparksDestinations(),
    ]);

  // Parse the official Parks Blog into discrete items (Fix 2 — no more
  // raw-XML byte slicing). Then log a per-source item count so a thin
  // briefing can always be traced back to a thin (or failed) feed.
  const parksBlogItems = parseFeedItems(parksBlogRss, 10);
  console.log(
    `[parkio-daily] Feeds parsed:\n` +
      `[parkio-daily]   Disney Parks Blog (official): ${parksBlogItems.length} items`,
  );
  for (const s of additionalSources) {
    console.log(
      `[parkio-daily]   ${s.name}: ` +
        (s.ok ? `${s.count} items` : `FETCH FAILED — ${s.err}`),
    );
  }
  const failedSources = additionalSources.filter((s) => !s.ok).map((s) => s.name);
  if (failedSources.length) {
    console.warn(
      `[parkio-daily] ${failedSources.length} source(s) failed to fetch: ${failedSources.join(", ")}`,
    );
  }
  const totalRssItems =
    parksBlogItems.length +
    additionalSources.reduce((n, s) => n + (s.ok ? s.count : 0), 0);
  console.log(
    `[parkio-daily] Total parsed RSS items across all feeds: ${totalRssItems}`,
  );

  // ── YouTube ─────────────────────────────────────────────────
  const [broadSearch, morrowSearch, wrightSearch] = await Promise.all([
    fetchYouTubeBroad(),
    fetchYouTubeFeatured("UCscn2aSpMrS2U_mf7OF-UwQ"),
    fetchYouTubeFeatured("UCCE7kTsZ1icykc8hazTRNjg"),
  ]);
  const { ids, featuredMeta } = mergeYouTubeIds(
    broadSearch.items,
    morrowSearch.items,
    wrightSearch.items,
  );
  const videoStats = ids.length > 0 ? await fetchYouTubeStats(ids) : { items: [] };
  const rankedVideos = rankTop10(videoStats.items, featuredMeta);
  console.log(
    `[parkio-daily] YouTube: ${broadSearch.items.length} broad + ` +
      `${morrowSearch.items.length} Morrow + ${wrightSearch.items.length} Wright ` +
      `→ ${ids.length} unique → ${rankedVideos.length} top-10 picks`,
  );

  // ── Claude ──────────────────────────────────────────────────
  const prompt = buildPrompt({
    etDate,
    slug,
    rssText: formatFeedItems(parksBlogItems),
    additionalText: stitchAdditionalSources(additionalSources),
    parksJson: JSON.stringify(parksDestinations).slice(0, 4_000),
    videosJson: JSON.stringify(rankedVideos),
    totalRssItems,
  });
  const claudeBody = JSON.stringify({
    model: MODEL,
    max_tokens: MAX_TOKENS,
    output_config: { effort: EFFORT },
    fallbacks: "default",
    messages: [{ role: "user", content: prompt }],
  });
  const claudeResult = await callClaudeWithRetry(claudeBody, {
    betas: [FALLBACK_BETA],
  });

  // ── Validate + format ──────────────────────────────────────
  const post = buildPost({
    claudeResult,
    etDate,
    slug,
    niceDate,
    rankedVideos,
  });

  // ── Write to disk ──────────────────────────────────────────
  mkdirSync(path.dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(post, null, 2) + "\n", "utf8");
  console.log(`[parkio-daily] Wrote ${outPath}`);

  // Fix 1: explicit story count + commit decision in the log.
  const storyCount = ["breaking", "bignews", "topstories", "icymi", "spotlight"].reduce(
    (n, k) => n + (Array.isArray(post.sections?.[k]) ? post.sections[k].length : 0),
    0,
  );
  console.log(
    `[parkio-daily] Stories generated: ${storyCount} written ` +
      `(breaking ${post.sections?.breaking?.length ?? 0}, ` +
      `bignews ${post.sections?.bignews?.length ?? 0}, ` +
      `topstories ${post.sections?.topstories?.length ?? 0}, ` +
      `icymi ${post.sections?.icymi?.length ?? 0}, ` +
      `spotlight ${post.sections?.spotlight?.length ?? 0}) ` +
      `+ ${post.videos?.length ?? 0} videos`,
  );
  console.log(
    `[parkio-daily] Commit expected: YES — ${slug}.json written` +
      (post.meta?.fallbackReason
        ? ` (note: fallbackReason=${post.meta.fallbackReason})`
        : ""),
  );

  // ── Cost log ───────────────────────────────────────────────
  if (claudeResult?.usage) {
    logCost(claudeResult.usage);
  }

  // ── Exit ───────────────────────────────────────────────────
  if (post.meta?.fallbackReason) {
    console.warn(
      `[parkio-daily] DONE (fallback: ${post.meta.fallbackReason})`,
    );
  } else {
    console.log("[parkio-daily] DONE");
  }
}

/* ──────────────────────────────────────────────────────────────
 * Routine draft mode — no API call
 * ────────────────────────────────────────────────────────────── */


function apiFallbackEnabled(value) {
  return String(value ?? "").trim().toLowerCase() !== "off";
}

/**
 * Read and check the routine's draft. Strict on purpose: unlike the API
 * path there is no model to ask again, so a draft that is not plainly
 * today's issue in the site's shape is refused, never repaired into one.
 * Returns { ok: true, post } or { ok: false, reason }.
 */
function loadRoutineDraft(file, { etDate, slug }) {
  if (!existsSync(file)) return { ok: false, reason: `${file} does not exist` };
  const raw = readFileSync(file, "utf8");
  if (Buffer.byteLength(raw, "utf8") > DRAFT_MAX_BYTES) {
    return { ok: false, reason: `draft is larger than ${DRAFT_MAX_BYTES} bytes` };
  }
  let post;
  try {
    post = JSON.parse(raw);
  } catch (err) {
    return { ok: false, reason: `draft is not valid JSON (${err.message})` };
  }
  const problems = checkRoutineDraft(post, { etDate, slug });
  if (problems.length) return { ok: false, reason: problems.join("; ") };
  return { ok: true, post };
}

function isHttpsUrl(u) {
  try {
    return new URL(u).protocol === "https:";
  } catch {
    return false;
  }
}

function checkRoutineDraft(post, { etDate, slug }) {
  const problems = [];
  if (!post || typeof post !== "object" || Array.isArray(post)) return ["draft is not an object"];
  if (post.slug !== slug) problems.push(`slug is "${post.slug}", expected "${slug}"`);
  if (post.date !== etDate) problems.push(`date is "${post.date}", expected "${etDate}"`);
  for (const f of ["title", "teaser"]) {
    if (typeof post[f] !== "string" || !post[f].trim()) problems.push(`missing ${f}`);
  }
  const sections = post.sections;
  if (!sections || typeof sections !== "object") return [...problems, "missing sections"];
  let stories = 0;
  for (const name of DRAFT_SECTIONS) {
    const sec = sections[name] ?? [];
    if (!Array.isArray(sec)) {
      problems.push(`sections.${name} is not a list`);
      continue;
    }
    sec.forEach((item, i) => {
      const at = `sections.${name}[${i}]`;
      if (!item || typeof item !== "object") return problems.push(`${at} is not an object`);
      stories++;
      for (const f of ["title", "body"]) {
        if (typeof item[f] !== "string" || !item[f].trim()) problems.push(`${at} missing ${f}`);
      }
      if (!item.source || typeof item.source.label !== "string" || !isHttpsUrl(item.source.url)) {
        problems.push(`${at} needs a source with a label and an https link`);
      }
      if (item.parkioInsight !== undefined) {
        const ins = item.parkioInsight;
        if (!ins || !INSIGHT_CATEGORIES.includes(ins.category) || typeof ins.text !== "string") {
          problems.push(`${at} has an invalid parkioInsight`);
        }
      }
    });
  }
  if (!Array.isArray(sections.bignews) || sections.bignews.length < 1) {
    problems.push("needs at least one bignews story");
  }
  if (stories < 3) problems.push(`only ${stories} stories; needs at least 3`);
  return problems;
}

/** One plain line for a video, built from YouTube's own data. */
function videoSummary(v) {
  const channel = String(v.channel || "").trim();
  return channel ? `New on YouTube from ${channel}.` : "New on YouTube.";
}

/**
 * Turn a checked routine draft into today's issue: add the YouTube top
 * 10 (ranked here, free API), run it through the same buildPost
 * validation and repairs as the API path, and write it.
 */
async function buildFromDraft({ draft, etDate, slug, niceDate, outPath }) {
  let rankedVideos = [];
  try {
    const [broadSearch, morrowSearch, wrightSearch] = await Promise.all([
      fetchYouTubeBroad(),
      fetchYouTubeFeatured("UCscn2aSpMrS2U_mf7OF-UwQ"),
      fetchYouTubeFeatured("UCCE7kTsZ1icykc8hazTRNjg"),
    ]);
    const { ids, featuredMeta } = mergeYouTubeIds(
      broadSearch.items,
      morrowSearch.items,
      wrightSearch.items,
    );
    const videoStats = ids.length > 0 ? await fetchYouTubeStats(ids) : { items: [] };
    rankedVideos = rankTop10(videoStats.items, featuredMeta);
  } catch (err) {
    // Videos are a side rail; never lose the issue over them.
    console.warn(`[parkio-daily] YouTube failed — publishing without videos: ${err.message}`);
  }
  const post = composeDraftPost({ draft, etDate, slug, niceDate, rankedVideos });
  mkdirSync(path.dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(post, null, 2) + "\n", "utf8");
  console.log(
    `[parkio-daily] Wrote ${outPath} from the routine draft with ${post.videos?.length ?? 0} videos. API cost: $0.`,
  );
}

function composeDraftPost({ draft, etDate, slug, niceDate, rankedVideos }) {
  const { meta: draftMeta, rightNow: _ignored, ...body } = draft;
  const withVideos = {
    ...body,
    videos: (rankedVideos ?? []).map((v) => ({ ...v, summary: videoSummary(v) })),
  };
  const post = buildPost({
    claudeResult: { content: [{ type: "text", text: JSON.stringify(withVideos) }] },
    etDate,
    slug,
    niceDate,
    rankedVideos,
  });
  post.meta.writer = "routine-draft";
  post.meta.sources = [
    "Morning routine draft, researched and fact-checked against official Disney pages",
    "YouTube Data API v3 (top 10 last 48h)",
  ];
  if (draftMeta && typeof draftMeta.factCheck === "string") {
    post.meta.factCheck = draftMeta.factCheck.slice(0, 2000);
  }
  return post;
}

/**
 * True when `now` is earlier than `notBefore` ("HH:MM") on the clock in
 * America/New_York. A malformed `notBefore` falls back to 06:40.
 */
function tooEarlyForApi(now, notBefore = API_NOT_BEFORE_ET) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(notBefore).trim());
  const limit = m ? Number(m[1]) * 60 + Number(m[2]) : 6 * 60 + 40;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const hour = Number(parts.find((p) => p.type === "hour")?.value);
  const minute = Number(parts.find((p) => p.type === "minute")?.value);
  return hour * 60 + minute < limit;
}

function writeStepOutput(key, value) {
  const file = process.env.GITHUB_OUTPUT;
  if (!file) return;
  try {
    writeFileSync(file, `${key}=${value}\n`, { flag: "a" });
  } catch {
    // Not fatal: the workflow treats a missing mode as "api".
  }
}

/* ──────────────────────────────────────────────────────────────
 * Date / slug helpers
 * ────────────────────────────────────────────────────────────── */

function todaysSlugAndDate() {
  const now = new Date();
  // YYYY-MM-DD in America/New_York (handles EDT/EST transitions)
  const etDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const slug = `parkio-daily-${etDate}`;
  const niceDate = new Date(etDate + "T00:00:00Z").toLocaleDateString("en-US", {
    timeZone: "UTC",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
  return { etDate, slug, niceDate };
}

/**
 * Weekday name for an issue date that is already YYYY-MM-DD in
 * America/New_York. Parsed at UTC midnight so the calendar day does not
 * shift, matching niceDate in todaysSlugAndDate().
 */
function weekdayForIssueDate(etDate) {
  return new Date(`${etDate}T00:00:00Z`).toLocaleDateString("en-US", {
    timeZone: "UTC",
    weekday: "long",
  });
}

/**
 * A plain day-by-day calendar around the issue date, e.g.
 * "2026-11-24 = Tuesday, November 24". Models are unreliable at working
 * out which weekday a date falls on, so the writer and the checker look
 * it up here instead. Covers `back` days before through `ahead` days
 * after the issue date.
 */
function buildCalendar(etDate, { back = 14, ahead = 30 } = {}) {
  const base = Date.parse(`${etDate}T00:00:00Z`);
  const lines = [];
  for (let d = -back; d <= ahead; d++) {
    const day = new Date(base + d * 86_400_000);
    const iso = day.toISOString().slice(0, 10);
    const label = day.toLocaleDateString("en-US", {
      timeZone: "UTC",
      weekday: "long",
      month: "long",
      day: "numeric",
    });
    lines.push(`${iso} = ${label}${d === 0 ? "  <- issue date" : ""}`);
  }
  return lines.join("\n");
}

/* ──────────────────────────────────────────────────────────────
 * RSS + themeparks.wiki + additional sources
 * ────────────────────────────────────────────────────────────── */

async function fetchParksBlogRss() {
  return await getText("https://disneyparksblog.com/feed/", {
    headers: {
      "User-Agent": PARKIO_USER_AGENT,
      Accept: "application/rss+xml, application/xml, text/xml, */*",
    },
    timeoutMs: PARKS_TIMEOUT_MS,
  });
}

async function fetchAdditionalSources() {
  const SOURCES = [
    { name: "WDWNT", url: "https://wdwnt.com/feed/" },
    { name: "AllEars.Net", url: "https://allears.net/feed/" },
    { name: "Disney Food Blog", url: "https://www.disneyfoodblog.com/feed/" },
    { name: "Disney Tourist Blog", url: "https://www.disneytouristblog.com/feed/" },
    { name: "Inside the Magic", url: "https://insidethemagic.net/feed/" },
  ];
  const headers = {
    "User-Agent": PARKIO_USER_AGENT,
    Accept: "application/rss+xml, application/xml, text/xml, */*",
  };
  // Isolated failures — one slow blog cannot take down the run.
  return await Promise.all(
    SOURCES.map(async (src) => {
      try {
        const xml = await getText(src.url, {
          headers,
          timeoutMs: SOURCE_TIMEOUT_MS,
        });
        // Fix 2: parse the feed into discrete items instead of slicing
        // the first 8 KB of raw XML (which gave Claude ~0–1 stories on
        // content-heavy WordPress feeds). Keep the 8 most recent items.
        const items = parseFeedItems(xml, 8);
        return {
          name: src.name,
          ok: true,
          bytes: xml.length,
          count: items.length,
          items,
        };
      } catch (err) {
        return {
          name: src.name,
          ok: false,
          count: 0,
          items: [],
          err: String(err?.message || err).slice(0, 200),
        };
      }
    }),
  );
}

/* ──────────────────────────────────────────────────────────────
 * RSS / Atom item parser (Fix 2)
 *
 * Lightweight, dependency-free. Handles both RSS (<item>) and Atom
 * (<entry>) feeds. Returns the N most recent items as flat objects:
 *   { title, link, pubDate, description }
 * `description` is the HTML-stripped article body (<content:encoded>
 * when the feed has it), capped at EXCERPT_CHARS. We deliberately do NOT
 * hand Claude raw markup — just real headlines + the article text.
 * ────────────────────────────────────────────────────────────── */

function parseFeedItems(xml, max = 10) {
  if (typeof xml !== "string" || !xml) return [];

  const stripCdata = (s) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
  const decodeEntities = (s) =>
    s
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&(?:apos|#0?39);/g, "'")
      .replace(/&#8217;/g, "’")
      .replace(/&#8216;/g, "‘")
      .replace(/&#8220;/g, "“")
      .replace(/&#8221;/g, "”")
      .replace(/&#8211;/g, "–")
      .replace(/&#8212;/g, "—")
      .replace(/&#8230;/g, "…")
      .replace(/&nbsp;/g, " ");
  const clean = (s) =>
    decodeEntities(stripCdata(s || ""))
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();

  const pickTag = (block, tags) => {
    for (const t of tags) {
      const m = block.match(
        new RegExp(`<${t}(?:\\s[^>]*)?>([\\s\\S]*?)</${t}>`, "i"),
      );
      if (m) return m[1];
    }
    return "";
  };
  const pickLink = (block) => {
    // Atom: <link href="..."/>. RSS: <link>...</link>.
    const attr = block.match(
      /<link[^>]*\bhref=["']([^"']+)["'][^>]*\/?>(?:<\/link>)?/i,
    );
    if (attr) return attr[1].trim();
    return clean(pickTag(block, ["link", "guid"]));
  };

  const isAtom = /<entry[\s>]/i.test(xml) && !/<item[\s>]/i.test(xml);
  const tag = isAtom ? "entry" : "item";
  const chunks = xml.split(new RegExp(`<${tag}(?:\\s[^>]*)?>`, "i")).slice(1);

  const items = [];
  for (const raw of chunks) {
    const block = raw.split(new RegExp(`</${tag}>`, "i"))[0];
    const title = clean(pickTag(block, ["title"]));
    if (!title) continue;
    const link = pickLink(block);
    const pubDate = clean(
      pickTag(block, ["pubDate", "published", "updated", "dc:date"]),
    );
    // Prefer the full article body over the short summary, so the writer
    // sees the dates and details instead of guessing them.
    let description = clean(
      pickTag(block, [
        "content:encoded",
        "content",
        "description",
        "summary",
      ]),
    );
    if (description.length > EXCERPT_CHARS) {
      description =
        description.slice(0, EXCERPT_CHARS).replace(/\s+\S*$/, "") + "…";
    }
    items.push({ title, link, pubDate, description });
    if (items.length >= max) break;
  }
  return items;
}

/* Format a list of parsed items into compact, Claude-readable text. */
function formatFeedItems(items) {
  if (!Array.isArray(items) || items.length === 0) {
    return "[no items parsed from this feed]";
  }
  return items
    .map((it, i) => {
      const meta = it.pubDate ? ` — ${it.pubDate}` : "";
      const link = it.link ? `\n   ${it.link}` : "";
      const desc = it.description ? `\n   ${it.description}` : "";
      return `${i + 1}. ${it.title}${meta}${link}${desc}`;
    })
    .join("\n\n");
}

async function fetchThemeparksDestinations() {
  return await getJson("https://api.themeparks.wiki/v1/destinations", {
    headers: { "User-Agent": PARKIO_USER_AGENT },
    timeoutMs: PARKS_TIMEOUT_MS,
  });
}

function stitchAdditionalSources(sources) {
  // Fix 2: emit parsed headline+excerpt items per source, not raw XML.
  // `=== name (N items) ===\n{formatted items}` blocks, `\n\n---\n\n` apart.
  return sources
    .map((s) =>
      s.ok
        ? `=== ${s.name} (${s.items?.length ?? 0} recent items) ===\n${formatFeedItems(
            s.items,
          )}`
        : `=== ${s.name} ===\n[unavailable: ${s.err || "unknown error"}]`,
    )
    .join("\n\n---\n\n");
}

/* ──────────────────────────────────────────────────────────────
 * YouTube
 * ────────────────────────────────────────────────────────────── */

function fetchYouTubeBroad() {
  const publishedAfter = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
  return getJson(
    "https://www.googleapis.com/youtube/v3/search?" +
      new URLSearchParams({
        part: "snippet",
        q:
          'disney parks OR disneyland OR "walt disney world" OR ' +
          '"magic kingdom" OR epcot OR "hollywood studios" OR "animal kingdom"',
        type: "video",
        publishedAfter,
        maxResults: "50",
        order: "date",
        relevanceLanguage: "en",
        regionCode: "US",
        safeSearch: "moderate",
        videoEmbeddable: "true",
        key: process.env.YOUTUBE_API_KEY,
      }).toString(),
    { timeoutMs: YOUTUBE_TIMEOUT_MS },
  );
}

function fetchYouTubeFeatured(channelId) {
  const publishedAfter = new Date(
    Date.now() - 7 * 24 * 60 * 60 * 1000,
  ).toISOString();
  return getJson(
    "https://www.googleapis.com/youtube/v3/search?" +
      new URLSearchParams({
        part: "snippet",
        type: "video",
        channelId,
        publishedAfter,
        maxResults: "5",
        order: "date",
        videoEmbeddable: "true",
        key: process.env.YOUTUBE_API_KEY,
      }).toString(),
    { timeoutMs: YOUTUBE_TIMEOUT_MS },
  );
}

function fetchYouTubeStats(ids) {
  return getJson(
    "https://www.googleapis.com/youtube/v3/videos?" +
      new URLSearchParams({
        part: "snippet,statistics",
        id: ids.join(","),
        key: process.env.YOUTUBE_API_KEY,
      }).toString(),
    { timeoutMs: YOUTUBE_TIMEOUT_MS },
  );
}

function mergeYouTubeIds(broad, morrow, wright) {
  // Tagged source so we know which channel a video came from. Dedupe
  // by videoId, preferring the 'featured' tag if it appears in both
  // sets. Cap at 50 (YouTube videos.list per-request limit).
  const tagged = [];
  for (const v of broad ?? []) {
    if (v?.id?.videoId) tagged.push({ id: v.id.videoId, source: "broad" });
  }
  for (const v of morrow ?? []) {
    if (v?.id?.videoId) {
      tagged.push({
        id: v.id.videoId,
        source: "featured",
        channelHandle: "PagingMrMorrow",
      });
    }
  }
  for (const v of wright ?? []) {
    if (v?.id?.videoId) {
      tagged.push({
        id: v.id.videoId,
        source: "featured",
        channelHandle: "wrightdownmainstreet",
      });
    }
  }

  const map = new Map();
  for (const t of tagged) {
    const existing = map.get(t.id);
    if (!existing || existing.source !== "featured") map.set(t.id, t);
  }
  const all = [...map.values()];
  const featured = all.filter((t) => t.source === "featured");
  const broadOnly = all.filter((t) => t.source === "broad");
  const capped = [...featured, ...broadOnly].slice(0, 50);

  const ids = capped.map((t) => t.id);
  const featuredMeta = {};
  for (const t of capped) {
    if (t.source === "featured") {
      featuredMeta[t.id] = { channelHandle: t.channelHandle };
    }
  }
  return { ids, featuredMeta };
}

function rankTop10(items, featuredMeta) {
  const all = (items ?? [])
    .filter((v) => v && v.id && v.statistics && v.statistics.viewCount)
    .map((v) => {
      const thumbs = v.snippet?.thumbnails || {};
      const thumb = thumbs.medium || thumbs.high || thumbs.default || {};
      const fm = featuredMeta[v.id];
      return {
        videoId: v.id,
        title: v.snippet?.title || "",
        channel: v.snippet?.channelTitle || "",
        publishedAt: v.snippet?.publishedAt || "",
        thumbnailUrl: thumb.url || "",
        viewCount: parseInt(v.statistics.viewCount, 10) || 0,
        url: `https://www.youtube.com/watch?v=${v.id}`,
        featuredHandle: fm?.channelHandle || null,
      };
    })
    .filter((v) => v.title && v.channel);

  // Reserve one slot per featured channel — most recent upload.
  const FEATURED_HANDLES = ["PagingMrMorrow", "wrightdownmainstreet"];
  const featuredPicks = [];
  for (const handle of FEATURED_HANDLES) {
    const fromChannel = all
      .filter((v) => v.featuredHandle === handle)
      .sort((a, b) => (a.publishedAt < b.publishedAt ? 1 : -1));
    if (fromChannel.length > 0) featuredPicks.push(fromChannel[0]);
  }
  const featuredIds = new Set(featuredPicks.map((v) => v.videoId));
  const fillers = all
    .filter((v) => !featuredIds.has(v.videoId))
    .sort((a, b) => b.viewCount - a.viewCount);
  const slotsLeft = Math.max(0, 10 - featuredPicks.length);
  const combined = [...featuredPicks, ...fillers.slice(0, slotsLeft)];
  combined.sort((a, b) => b.viewCount - a.viewCount);

  // Strip the featuredHandle helper field — keep the schema clean.
  return combined.slice(0, 10).map(({ featuredHandle, ...keep }) => keep);
}

/* ──────────────────────────────────────────────────────────────
 * Claude prompt template
 * ────────────────────────────────────────────────────────────── */

function buildPrompt({
  etDate,
  slug,
  rssText,
  additionalText,
  parksJson,
  videosJson,
  totalRssItems = 0,
}) {
  const issueWeekday = weekdayForIssueDate(etDate);
  return `You are writing the Parkio Daily briefing for ${issueWeekday}, ${etDate} (America/New_York).

SOURCE VOLUME TODAY: ${totalRssItems} parsed article items across all RSS feeds (plus the themeparks.wiki resort directory and the YouTube list below). Treat this as a normal news day unless that count is very low (≈5 or fewer items total).

After you write it, a separate fact-check reads every date, price, opening, closing and status claim against the sources and Disney's own pages. Claims it cannot confirm are cut. Write only what the sources below actually say.

Parkio Daily is a fast, trusted morning briefing for Disney park guests. It is NOT a blog. It feels like a quick read that helps a guest plan their park day. Every word is yours — no copy/paste from sources, no paraphrased blog posts.

Output ONE JSON object — no commentary, no markdown fences — that conforms exactly to the schema below.

GUARDRAILS — read carefully, follow strictly:
1. ORIGINAL LANGUAGE ONLY. Do NOT copy any phrasing from the source feeds. Do NOT paraphrase entire articles. Each story must be summarized in 1–2 sentences using ENTIRELY ORIGINAL language. The Parkio voice is fast, plain, direct. If you find yourself echoing source phrasing, rewrite.
2. COMBINE DUPLICATES. If multiple sources cover the same story (e.g., WDWNT, AllEars, and Inside the Magic all covering one announcement), merge into ONE summary item. Never list the same story twice.
3. NO INVENTION. Every factual claim — names, dates, closures, openings, prices — MUST be stated in AT LEAST ONE source item below, in that item's own text. Do not fill in a detail the item does not state, even if you believe you know it. The themeparks.wiki block is a resort and park directory, not live ride status; do not treat it as attraction status. If you cannot ground a claim, drop the item. Do not speculate.
4. NO-NEWS FALLBACK — LAST RESORT ONLY. Only use this if SOURCE VOLUME TODAY is genuinely low (≈5 or fewer total items) AND none describe a real development. In that case respond with a single bignews item titled "No major updates today" with a short body noting the parks are operating normally, and set sections.breaking and sections.icymi to []. Do NOT use this fallback on a normal news day just because writing is harder — if there are real items, cover them.
5. ACCURACY OVER VOLUME. Aim for 6–10 distinct, well-grounded stories across all sections. Fewer is fine: a short, correct issue beats a long one with a wrong date in it. Prefer stories the Disney Parks Blog confirms, then stories with a clear dated report. Never pad with speculation or with a story you can only half ground.
6. TOPIC DIVERSITY — strict. Each item across ALL sections (breaking + bignews + topstories + icymi + spotlight) must cover a DISTINCT story. Aim for breadth — different parks, different categories (attractions, food, merchandise, entertainment, transportation, characters, news), different angles. A reader should never feel like they're reading the same story rephrased twice.
7. PARKIO INSIGHT — REQUIRED for every item in breaking, bignews, topstories, and spotlight. This is the Parkio differentiator. The field is an OBJECT with two keys:
   {
     "category": one of EXACTLY: "crowd-impact" | "timing-advantage" | "opportunity" | "avoid-risk",
     "text": 1–2 sentences, clear and actionable, guest-focused
   }
   Categories — pick the SINGLE best fit:
     • "crowd-impact"     — heavier waits, traffic, congestion likely from this story
     • "timing-advantage" — a window where the guest gets a clear edge (early entry, off-peak, etc.)
     • "opportunity"      — something new to seek out (food, merch, character meet)
     • "avoid-risk"       — a reason to skip, reroute, or expect disappointment
   SOFT LANGUAGE — never absolute. Use probabilistic phrasing: "likely", "usually", "tends to", "may", "often". Do NOT promise outcomes ("will", "guaranteed", "definitely"). Crowd patterns vary hour-to-hour; the insight is guidance, not a forecast.
   Tell the guest what to DO next ("Ride X early", "Skip Tomorrowland after lunch", "Grab the new merch before noon") — do NOT just restate the story.
   Examples (good):
     - { "category": "crowd-impact",     "text": "Tomorrowland tends to fill up by 11am with the new attraction open. Riding TRON or Space Mountain in the first hour usually keeps waits under 20 minutes." }
     - { "category": "timing-advantage", "text": "EPCOT's festival crowds usually thin during the dinner hour. Walk-on windows for Soarin' often open between 6–7pm." }
     - { "category": "opportunity",      "text": "The new Toy Story merchandise is likely to sell out fast at flagship locations. Worth a stop at Once Upon a Toy in Disney Springs early today." }
     - { "category": "avoid-risk",       "text": "Hollywood Studios construction noise tends to be loudest mid-morning near Sunset Boulevard. Plan dining or relaxation breaks elsewhere until after 1pm." }
   Examples (BAD — do not write):
     - "Expect crowds." (too short, generic)
     - "TRON wait times will hit 90 minutes today." (absolute prediction)
     - "This is exciting news." (not actionable)
     - "Wait times are increasing." (just restates the story)
   Do NOT include parkioInsight on icymi items (those are recap-only).
8. TONE. Fast. Clear. Actionable. Sounds like a daily briefing a smart friend would text you, not a press release. Short sentences. No clickbait. No emojis. No exclamation points.
9. VIDEO SUMMARIES are 1–2 sentences and based ONLY on the video's title + channel. Do not invent details about what's inside the video.
10. EXACT VIDEOS. Use the EXACT 10 videos provided in TOP 10 YOUTUBE VIDEOS — copy each field verbatim and ADD a "summary" field per video.
11. NO BREAKING-NEWS UNLESS SOURCED. Every breaking-news item must be supported by the source data. If nothing is genuinely breaking, set sections.breaking to [].
12. DATE THE NEWS. Each feed item includes its publication date. Describe that item by its real publication day (for example "Monday afternoon"), never as "today" or "this morning", unless that source's pubDate falls on the issue date ${etDate} in America/New_York.
13. ANNOUNCEMENTS STAY ANNOUNCEMENTS. Keep "coming", "expected", and "planned" wording as-is. Never turn an announcement into a debut, an opening, or a "now open" claim.
14. NO INVENTED STATUS. Do not invent attraction status — closures, final seasons, outages, or openings — that is not in a provided source.
15. OFFICIAL vs REPORTED. The Disney Parks Blog is Disney's own word. The community blogs are reports. When a story rests ONLY on community blogs, say so in the body ("WDWNT reports…", "according to AllEars") and keep their hedges ("expected", "rumored"). Set "source" to the item you used — the Disney Parks Blog link when Disney covers the story.
16. DATES AND WEEKDAYS. Only write a date or weekday that a source states. Whenever you pair a weekday with a date ("Tuesday, December 2"), look the pair up in the CALENDAR below — never work it out yourself. Never add a year, day or time a source does not give.
17. NO "RIGHT NOW" RIDES. Parkio has no live wait-time data in this prompt, so do NOT include a "rightNow" block.

SCHEMA (produce this object):
{
  "title": string,
  "slug": string (must equal "${slug}"),
  "date": string (must equal "${etDate}"),
  "teaser": string (1–2 sentences, ≤160 chars; SEO + email subject/preview + first email line. Lead with the single most concrete, useful, timely fact grounded in a dated source — a name, a park, a number, a date — not vague hype. Good: "A new [attraction] is coming [date], from Monday's report." Bad: "You won't believe what Disney just announced!" No source phrasing),
  "sections": {
    "breaking":   [ { "title", "body", "parkSlug?", "source": { "label", "url" }, "parkioInsight": { "category", "text" } } ],   // 0–2 (only genuinely breaking, sourced)
    "bignews":    [ { ...same shape with parkioInsight object } ],                                                                 // 1–3
    "topstories": [ { ...same shape with parkioInsight object } ],                                                                 // 2–5
    "icymi":      [ { "title", "body", "parkSlug?", "source": { "label", "url" } } ],                                              // 0–3, NO parkioInsight
    "spotlight":  [ { "title", "body", "parkSlug?", "source?": { "label", "url" }, "ctaLabel?", "parkioInsight": { "category", "text" } } ]   // exactly 1
    // Aim for 6–10 DISTINCT stories total; fewer is fine. Every news item carries the "source" it came from.
  },
  "videos": [
    { "title", "channel", "url", "thumbnailUrl", "videoId", "viewCount", "publishedAt", "summary" }
  ]
}

parkSlug enum: magic-kingdom | epcot | hollywood-studios | animal-kingdom | disneyland | california-adventure.

CALENDAR (use this for every weekday/date pair):
${buildCalendar(etDate)}

RESEARCH — Disney Parks Blog (OFFICIAL — Disney's own word), parsed recent items [title — date / link / article text]:
${rssText}

RESEARCH — Additional Disney sources (REPORTED — community blogs, not Disney), parsed recent items [title — date / link / article text]:
${additionalText}

RESEARCH — themeparks.wiki destinations (resort and park directory, not live ride status):
${parksJson}

TOP 10 YOUTUBE VIDEOS (last 48h, ranked by views — copy verbatim into "videos", add a 1–2 sentence "summary" for each):
${videosJson}

Return the JSON object only.`;
}

/* ──────────────────────────────────────────────────────────────
 * Claude API call (with retry)
 * ────────────────────────────────────────────────────────────── */

async function callClaudeWithRetry(body, { betas = [] } = {}) {
  for (let attempt = 1; attempt <= CLAUDE_RETRIES; attempt++) {
    try {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "anthropic-version": "2023-06-01",
          "content-type": "application/json",
          "x-api-key": process.env.ANTHROPIC_API_KEY,
          ...(betas.length ? { "anthropic-beta": betas.join(",") } : {}),
        },
        body,
        signal: AbortSignal.timeout(CLAUDE_TIMEOUT_MS),
      });
      if (res.ok) {
        return await res.json();
      }
      // Capture Anthropic's error body so callers can surface details.
      let errBody = null;
      try {
        errBody = await res.json();
      } catch {
        try {
          errBody = { message: (await res.text()).slice(0, 500) };
        } catch {
          errBody = null;
        }
      }
      const detail =
        errBody?.error?.message ||
        errBody?.message ||
        errBody?.error?.type ||
        `HTTP ${res.status}`;
      console.warn(
        `[parkio-daily] Claude attempt ${attempt}/${CLAUDE_RETRIES} failed: ${res.status} ${detail}`,
      );
      // Retry on 5xx + 429 (transient). 4xx other than 429 = configuration
      // problem (bad key, invalid model, malformed body) — won't help to retry.
      const retryable = res.status === 429 || res.status >= 500;
      if (!retryable) {
        return {
          parkioFailure: true,
          statusCode: res.status,
          error: errBody?.error || { message: detail },
        };
      }
    } catch (err) {
      console.warn(
        `[parkio-daily] Claude attempt ${attempt}/${CLAUDE_RETRIES} threw: ${
          err?.message || err
        }`,
      );
    }
    if (attempt < CLAUDE_RETRIES) await sleep(CLAUDE_WAIT_MS);
  }
  return {
    parkioFailure: true,
    statusCode: null,
    error: { message: "all-retries-exhausted" },
  };
}

/* ──────────────────────────────────────────────────────────────
 * Validate + format JSON (matches the n8n Validate node behavior)
 * ────────────────────────────────────────────────────────────── */

const VALID_PARKS = [
  "magic-kingdom",
  "epcot",
  "hollywood-studios",
  "animal-kingdom",
  "disneyland",
  "california-adventure",
];

/** Whole place names with no live-waits page. Not a substring match. */
const NO_LIVE_WAITS_PLACE = /\b(?:blizzard beach|typhoon lagoon|disney springs)\b/i;

/**
 * Whole theme-park names. "Inside the Magic" does not match Magic Kingdom.
 * "Disneyland Resort" does not count as Disneyland: the resort name is the
 * complex, and the live-waits page is Disneyland Park. "Disneyland" and
 * "Disneyland Park" still count.
 */
const THEME_PARK_NAME =
  /\b(?:magic kingdom|epcot|hollywood studios|animal kingdom|(?:disney\s+)?california adventure)\b|\bdisneyland\b(?!\s+resort)/i;

/**
 * Keep the model's parkSlug, with main's allowed-list check.
 * Null it only when the title and body name a water park or Disney Springs
 * and do not name a theme park. Never invent a slug, and never replace
 * one slug with a different one.
 *
 * Returns undefined when main would delete an invalid slug.
 */
function inferParkSlug(text, modelSlug) {
  const story = String(text ?? "");
  if (NO_LIVE_WAITS_PLACE.test(story) && !THEME_PARK_NAME.test(story)) return null;
  if (modelSlug && !VALID_PARKS.includes(modelSlug)) return undefined;
  return modelSlug;
}

function buildPost({ claudeResult, etDate, slug, niceDate, rankedVideos }) {
  const hadFailure =
    !claudeResult ||
    claudeResult.parkioFailure ||
    claudeResult.type === "error" ||
    (typeof claudeResult.statusCode === "number" &&
      claudeResult.statusCode >= 400);
  // Sonnet 5.5 returns a thinking block before the answer, so take the
  // last text block rather than content[0].
  const rawText = finalText(claudeResult);

  // Fallback path — same minimal-but-valid DailyPost shape the n8n
  // validate node produces. Videos pass through from the upstream rank
  // step so the rail still has content.
  function fallbackPost(reason, detail) {
    return {
      title: `Parkio Daily — ${niceDate}`,
      slug,
      date: etDate,
      teaser:
        "No major Disney parks updates today. Operations look normal — check Parkio for live wait times.",
      rightNow: { headline: "Best rides right now", rides: [] },
      sections: {
        breaking: [],
        bignews: [
          {
            title: "No major updates today",
            body: "No major updates found today. Check live park data in Parkio.",
            parkioInsight: {
              category: "opportunity",
              text: "Quiet news days often mean shorter standby waits at headliners. Check live waits in Parkio and pick a high-priority ride to start with.",
            },
          },
        ],
        topstories: [],
        icymi: [],
        spotlight: [],
      },
      videos: (rankedVideos ?? []).map((v) => ({ ...v, summary: v.title || "" })),
      meta: {
        aiGenerated: false,
        fallbackReason: reason,
        fallbackDetail: detail || null,
        sources: ["fallback"],
      },
    };
  }

  let post;
  let usedFallback = false;
  let fallbackReason = null;

  if (hadFailure || !rawText) {
    usedFallback = true;
    fallbackReason = "claude-failure";
    const detail =
      claudeResult?.error?.message ||
      claudeResult?.error?.type ||
      claudeResult?.message ||
      (typeof claudeResult?.statusCode === "number"
        ? `HTTP ${claudeResult.statusCode}`
        : "no-response");
    post = fallbackPost(fallbackReason, detail);
  } else {
    // Strip any accidental markdown fence
    const jsonStr = rawText
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/```\s*$/, "")
      .trim();
    try {
      post = JSON.parse(jsonStr);
    } catch (e) {
      // Non-JSON output — fall back rather than throw, so the morning
      // still publishes something.
      usedFallback = true;
      fallbackReason = "json-parse-failure";
      post = fallbackPost(fallbackReason, e.message);
    }
  }

  // No live ride data reaches the writer, so a "Best rides right now"
  // box could only be made up. The site and feed treat it as optional.
  if (!usedFallback && post && typeof post === "object" && "rightNow" in post) {
    delete post.rightNow;
  }

  // Fix 1: REPAIR-AND-WARN instead of throw. A single malformed field
  // from Claude should never blow up the whole run (which left no commit
  // and a silent multi-day outage). We fix what we safely can, drop the
  // specific offending piece otherwise, collect warnings for the log, and
  // still publish. The run only hard-fails earlier, on a true API failure
  // with no usable response (that path already produced a fallback post).
  const validationWarnings = [];
  if (!usedFallback) {
    // Top-level required fields — repair from known-good values.
    if (!post.title || typeof post.title !== "string") {
      validationWarnings.push("missing/invalid title — repaired");
      post.title = `Parkio Daily — ${niceDate}`;
    }
    if (
      !post.slug ||
      typeof post.slug !== "string" ||
      !/^parkio-daily-\d{4}-\d{2}-\d{2}$/.test(post.slug)
    ) {
      validationWarnings.push(`slug "${post.slug}" invalid — repaired to ${slug}`);
      post.slug = slug;
    }
    if (!post.date || typeof post.date !== "string") {
      validationWarnings.push("missing/invalid date — repaired");
      post.date = etDate;
    }
    if (!post.teaser || typeof post.teaser !== "string") {
      validationWarnings.push("missing/invalid teaser — repaired");
      post.teaser =
        "Today's Disney parks briefing from Parkio — wait times, news, and what to do.";
    }
    if (post.teaser.length > 220) {
      validationWarnings.push(`teaser ${post.teaser.length} chars — truncated to 220`);
      post.teaser = post.teaser.slice(0, 217).replace(/\s+\S*$/, "") + "…";
    }
    // Section items: drop an invalid parkSlug, keep the story.
    // Null the slug only when the story names a water park or Disney
    // Springs and names no theme park. See inferParkSlug.
    for (const [secName, sec] of Object.entries(post.sections ?? {})) {
      if (!Array.isArray(sec)) continue;
      for (const item of sec) {
        if (!item || typeof item !== "object") continue;
        const next = inferParkSlug(`${item.title ?? ""} ${item.body ?? ""}`, item.parkSlug);
        if (next === undefined) {
          if (item.parkSlug) {
            validationWarnings.push(
              `${secName}: dropped invalid parkSlug "${item.parkSlug}"`,
            );
            delete item.parkSlug;
          }
          continue;
        }
        if (item.parkSlug !== next) {
          if (item.parkSlug && next === null) {
            validationWarnings.push(
              `${secName}: dropped parkSlug "${item.parkSlug}" — water park or Disney Springs`,
            );
          }
          item.parkSlug = next;
        }
      }
    }
    for (const ride of post.rightNow?.rides ?? []) {
      if (ride && ride.parkSlug && !VALID_PARKS.includes(ride.parkSlug)) {
        validationWarnings.push(
          `rightNow: dropped invalid parkSlug "${ride.parkSlug}"`,
        );
        delete ride.parkSlug;
      }
    }
    // Videos: rebuild from ranked list if missing; drop malformed entries.
    if (!Array.isArray(post.videos)) {
      validationWarnings.push("videos not an array — rebuilt from ranked list");
      post.videos = (rankedVideos ?? []).map((v) => ({
        ...v,
        summary: v.title || "",
      }));
    }
    if (post.videos.length > 10) post.videos = post.videos.slice(0, 10);
    const beforeVideos = post.videos.length;
    post.videos = post.videos.filter(
      (v) =>
        v &&
        ["title", "channel", "url", "summary"].every(
          (k) => v[k] && typeof v[k] === "string",
        ),
    );
    if (post.videos.length !== beforeVideos) {
      validationWarnings.push(
        `dropped ${beforeVideos - post.videos.length} malformed video(s)`,
      );
    }
    for (const v of post.videos) {
      if (
        typeof v.viewCount !== "undefined" &&
        typeof v.viewCount !== "number"
      ) {
        v.viewCount = parseInt(v.viewCount, 10) || 0;
      }
    }
  }

  // Auto-attach internal metadata so the website renders the AI badge
  post.updatedAt = new Date().toISOString();
  post.type = "daily-briefing";
  post.meta = Object.assign(
    {
      aiGenerated: !usedFallback,
      sources: [
        "Disney Parks Blog RSS (official)",
        "WDWNT, AllEars.Net, Disney Food Blog, Disney Tourist Blog, Inside the Magic RSS (reported)",
        "themeparks.wiki destinations",
        "YouTube Data API v3 (top 10 last 48h)",
      ],
      generatedAt: new Date().toISOString(),
    },
    post.meta || {},
  );
  if (usedFallback) post.meta.fallbackReason = fallbackReason;

  // Fix 1: record + log any repairs so a degraded-but-published run is
  // visible in the Action log without failing the whole build.
  if (validationWarnings.length) {
    post.meta.validationWarnings = validationWarnings;
    console.warn(
      `[parkio-daily] ${validationWarnings.length} validation issue(s) repaired (run NOT failed):`,
    );
    for (const w of validationWarnings) console.warn(`[parkio-daily]    - ${w}`);
  } else if (!usedFallback) {
    console.log("[parkio-daily] Validation: clean — no repairs needed.");
  }

  // Detect Claude's own "no-news" fallback
  if (!usedFallback) {
    const breaking = post.sections?.breaking ?? [];
    const big = post.sections?.bignews ?? [];
    if (
      breaking.length === 0 &&
      big.some((b) => /no major updates/i.test(b.title))
    ) {
      post.meta.fallbackReason = "no-news";
    }
  }

  // Per-run token usage — preserved on the post so cost can be tracked
  // historically via a grep across content/guide/daily.
  if (claudeResult?.usage) {
    post.meta.tokens = {
      input: claudeResult.usage.input_tokens,
      output: claudeResult.usage.output_tokens,
      costUsd: Number(
        (
          (claudeResult.usage.input_tokens * PRICE_INPUT_PER_M +
            claudeResult.usage.output_tokens * PRICE_OUTPUT_PER_M) /
          1_000_000
        ).toFixed(4),
      ),
    };
  }

  return post;
}

/* ──────────────────────────────────────────────────────────────
 * Helpers — fetch wrappers, env, sleep, cost log
 * ────────────────────────────────────────────────────────────── */

async function getText(url, { headers = {}, timeoutMs = 30_000 } = {}) {
  const res = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(timeoutMs),
    redirect: "follow",
  });
  if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`);
  return await res.text();
}

async function getJson(url, { headers = {}, timeoutMs = 30_000 } = {}) {
  const res = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(timeoutMs),
    redirect: "follow",
  });
  if (!res.ok) {
    const detail = (await res.text().catch(() => "")).slice(0, 300);
    throw new Error(`${url} → HTTP ${res.status}: ${detail}`);
  }
  return await res.json();
}

/* Text of the model's answer: the last text block in the response. */
function finalText(claudeResult) {
  const blocks = Array.isArray(claudeResult?.content) ? claudeResult.content : [];
  const texts = blocks.filter((b) => b?.type === "text" && typeof b.text === "string");
  return texts.length ? texts[texts.length - 1].text : "";
}

function requireEnv(keys) {
  const missing = keys.filter((k) => !process.env[k]);
  if (missing.length > 0) {
    console.error(`Missing required env vars: ${missing.join(", ")}`);
    process.exit(1);
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function stringSlice(maybeStr, max) {
  return typeof maybeStr === "string"
    ? maybeStr.slice(0, max)
    : JSON.stringify(maybeStr).slice(0, max);
}

function logCost(usage) {
  const input = usage.input_tokens ?? 0;
  const output = usage.output_tokens ?? 0;
  const cost =
    (input * PRICE_INPUT_PER_M + output * PRICE_OUTPUT_PER_M) / 1_000_000;
  console.log(
    `[parkio-daily] Claude usage: ${input} input + ${output} output tokens ≈ $${cost.toFixed(
      4,
    )}`,
  );
}
