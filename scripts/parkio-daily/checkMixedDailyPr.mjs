#!/usr/bin/env node
/**
 * checkMixedDailyPr.mjs — PR check that refuses a pull request which edits a
 * Parkio Daily issue AND anything else in the same change.
 *
 * Why: the no-approval Daily publish (parkio-daily-publish.yml) can only ship
 * commits that touch Daily content alone (see composeValidatedHistory.mjs).
 * A merged PR that mixes an issue correction with site code is held back
 * until a production release is approved, and every Daily publish after it
 * fails closed in the meantime. That happened with PR #59 (Nov 28 issue
 * edit plus build.mjs and tests): Nov 29 and Nov 30 could not publish.
 *
 * Rule: a PR may change Daily content files, or other files, but not both.
 * Daily content files are the publish allowlist (isAllowedPath).
 */

import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { isAllowedPath } from "./validatePublishCandidate.mjs";

/**
 * Pure function over the PR's changed paths.
 * @param {string[]} changedPaths
 * @returns {{ mixed: boolean, dailyPaths: string[], otherPaths: string[] }}
 */
export function findMixedChange(changedPaths) {
  const dailyPaths = changedPaths.filter((p) => isAllowedPath(p));
  const otherPaths = changedPaths.filter((p) => !isAllowedPath(p));
  return {
    mixed: dailyPaths.length > 0 && otherPaths.length > 0,
    dailyPaths,
    otherPaths,
  };
}

function changedPathsBetween(base, head) {
  return execFileSync("git", ["diff", "--name-only", base, head], {
    encoding: "utf8",
  })
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
}

// CLI: node checkMixedDailyPr.mjs [base] [head]
// Defaults to HEAD^1 HEAD, which on a pull_request checkout is the PR's
// merge commit against its base branch (needs fetch-depth: 2).
if (process.argv[1] && process.argv[1] === fileURLToPath(import.meta.url)) {
  const base = process.argv[2] || "HEAD^1";
  const head = process.argv[3] || "HEAD";
  const result = findMixedChange(changedPathsBetween(base, head));
  if (result.mixed) {
    console.error(
      "::error::This PR changes Parkio Daily issue files and other files together. " +
        "Split it: put the issue corrections in their own PR. A mixed PR blocks the " +
        "daily publish until a production release is approved."
    );
    console.error("Daily issue files:");
    for (const p of result.dailyPaths) console.error(`  ${p}`);
    console.error("Other files:");
    for (const p of result.otherPaths) console.error(`  ${p}`);
    process.exit(1);
  }
  console.log(
    result.dailyPaths.length > 0
      ? `Daily issue files only (${result.dailyPaths.length}); safe for the daily publish.`
      : "No Daily issue files changed."
  );
  process.exit(0);
}
