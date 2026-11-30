import { describe, expect, it } from "vitest";

import { findMixedChange } from "../scripts/parkio-daily/checkMixedDailyPr.mjs";

describe("findMixedChange", () => {
  it("allows a PR that only corrects Daily issue files", () => {
    const r = findMixedChange([
      "content/guide/daily/parkio-daily-2026-11-25.json",
      "content/social/parkio-daily-2026-11-25.md",
    ]);
    expect(r.mixed).toBe(false);
    expect(r.dailyPaths).toHaveLength(2);
  });

  it("allows a PR that only changes site code", () => {
    const r = findMixedChange(["app/page.tsx", "scripts/parkio-daily/build.mjs"]);
    expect(r.mixed).toBe(false);
    expect(r.dailyPaths).toHaveLength(0);
  });

  it("flags a PR that mixes an issue correction with code (the PR #59 shape)", () => {
    const r = findMixedChange([
      "content/guide/daily/parkio-daily-2026-11-28.json",
      "scripts/parkio-daily/build.mjs",
      "tests/dailyBuildPrompt.test.ts",
    ]);
    expect(r.mixed).toBe(true);
    expect(r.dailyPaths).toEqual(["content/guide/daily/parkio-daily-2026-11-28.json"]);
    expect(r.otherPaths).toEqual([
      "scripts/parkio-daily/build.mjs",
      "tests/dailyBuildPrompt.test.ts",
    ]);
  });

  it("treats other content files as code, not Daily issue files", () => {
    const r = findMixedChange([
      "content/social/parkio-daily-2026-11-28.md",
      "content/guide/daily/README.md",
    ]);
    expect(r.mixed).toBe(true);
  });

  it("does nothing for an empty change", () => {
    expect(findMixedChange([]).mixed).toBe(false);
  });
});
