// @vitest-environment jsdom
import { createElement } from "react";
import { readFileSync } from "node:fs";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DailyBriefing } from "@/components/DailyBriefing";
import type { DailyPost } from "@/lib/guideDaily";
import { validateCheckedIssue } from "../scripts/parkio-daily/ingestCheckedDaily.mjs";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) =>
    createElement("a", { href, ...rest }, children),
}));

afterEach(() => {
  cleanup();
});

describe("Nov 20 advice labels on the guide page", () => {
  it("shows Our pick, Parkio tip, the briefing line, sources, and the iPhone footer", () => {
    const markdown = readFileSync("fixtures/parkio-daily-checked/sample.md", "utf8");
    const log = JSON.parse(readFileSync("fixtures/parkio-daily-checked/sample.factcheck.json", "utf8"));
    const checked = validateCheckedIssue({
      markdown,
      log,
      expectedDate: "2026-11-28",
    });
    expect(checked.ok, checked.problems?.join("\n")).toBe(true);

    render(createElement(DailyBriefing, { post: checked.post as DailyPost }));

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "Parkio Daily for November 28, 2026",
    );
    expect(screen.getByText("Daily briefing")).toBeTruthy();
    expect(screen.getByText("Saturday, November 28, 2026")).toBeTruthy();
    expect(screen.getAllByText("Our pick")).toHaveLength(3);
    expect(screen.getAllByText("MK").length).toBeGreaterThan(0);
    expect(screen.getAllByText("EP").length).toBeGreaterThan(0);
    expect(screen.getAllByText("HS").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Parkio tip").length).toBeGreaterThan(0);
    expect(screen.getAllByText("What this means for your day").length).toBeGreaterThan(0);
    expect(screen.getByText("Source: ThemeParks.wiki ↗")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Parkio for iPhone" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Best rides right now" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Breaking news" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Big news" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Spotlight" })).toBeTruthy();
  });
});
