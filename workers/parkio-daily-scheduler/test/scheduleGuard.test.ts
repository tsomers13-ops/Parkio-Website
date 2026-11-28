import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import worker, { type Env } from "../src/index";
import { DispatchGuard, type DurableObjectStorageLike } from "../src/dispatchGuard";
import {
  HEALTH_CHECK_CRONS,
  PUBLISH_CRONS,
  purposeForCron,
  timeGuard,
} from "../src/schedule";

/**
 * Placeholder standing in for the Worker secret GITHUB_DISPATCH_TOKEN.
 * Not a credential. Tests assert it never appears in a body or a log line.
 */
const SECRET_PLACEHOLDER = "not-a-credential";

const DAILY_BODY = '{"ref":"main","inputs":{"publish":"true"}}';
const HEALTH_BODY = '{"ref":"main"}';

class FakeStorage implements DurableObjectStorageLike {
  private values = new Map<string, string>();
  async get(key: string): Promise<string | undefined> {
    return this.values.get(key);
  }
  async put(key: string, value: string): Promise<void> {
    this.values.set(key, value);
  }
  async delete(key: string): Promise<void> {
    this.values.delete(key);
  }
}

function makeEnv(overrides: Partial<Env> = {}): Env {
  const guard = new DispatchGuard({ storage: new FakeStorage() });
  return {
    GITHUB_DISPATCH_TOKEN: SECRET_PLACEHOLDER,
    DISPATCH_GUARD: {
      idFromName: (_name: string) => "fixed-id",
      get: (_id: string) => ({
        fetch: (url: string) => guard.fetch(new Request(url)),
      }),
    } as unknown as DurableObjectNamespace,
    GITHUB_OWNER: "tsomers13-ops",
    GITHUB_REPO: "Parkio-Website",
    GITHUB_REF: "main",
    GITHUB_WORKFLOW_FILE: "parkio-daily-checked.yml",
    HEALTH_CHECK_WORKFLOW_FILE: "parkio-daily-health-check.yml",
    TARGET_HOUR_ET: "6",
    TARGET_MINUTE_ET: "50",
    HEALTH_CHECK_HOUR_ET: "7",
    HEALTH_CHECK_MINUTE_ET: "15",
    ...overrides,
  };
}

function parseJsonc(text: string): {
  name: string;
  env?: unknown;
  triggers: { crons: string[] };
  vars: Record<string, string>;
} {
  const stripped = text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  return JSON.parse(stripped);
}

function loadWranglerConfig() {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  return parseJsonc(readFileSync(join(root, "wrangler.jsonc"), "utf8"));
}

interface Captured {
  url: string;
  body: string;
  authorization: string;
}

async function runCron(cron: string, iso: string, env: Env): Promise<Captured[]> {
  const captured: Captured[] = [];
  globalThis.fetch = vi.fn(async (url: string, init?: RequestInit) => {
    const headers = (init?.headers ?? {}) as Record<string, string>;
    captured.push({
      url: String(url),
      body: String(init?.body ?? ""),
      authorization: headers.Authorization ?? "",
    });
    return { ok: true, status: 204, text: async () => "" } as Response;
  }) as unknown as typeof fetch;

  const pending: Promise<unknown>[] = [];
  await worker.scheduled(
    { cron, scheduledTime: Date.parse(iso), type: "scheduled" } as ScheduledEvent,
    env,
    {
      waitUntil(p: Promise<unknown>) {
        pending.push(p);
      },
      passThroughOnException() {},
    } as ExecutionContext
  );
  await Promise.all(pending);
  return captured;
}

describe("wrangler.jsonc — workflow file, ref, and crons", () => {
  const config = loadWranglerConfig();

  it("names this worker and defines no env, so deploy takes --config and --name and no --env", () => {
    expect(config.name).toBe("parkio-daily-scheduler");
    expect(config.env).toBeUndefined();
  });

  it("points the Daily dispatch at parkio-daily-checked.yml on main at 6:50", () => {
    expect(config.vars.GITHUB_OWNER).toBe("tsomers13-ops");
    expect(config.vars.GITHUB_REPO).toBe("Parkio-Website");
    expect(config.vars.GITHUB_REF).toBe("main");
    expect(config.vars.GITHUB_WORKFLOW_FILE).toBe("parkio-daily-checked.yml");
    expect(config.vars.TARGET_HOUR_ET).toBe("6");
    expect(config.vars.TARGET_MINUTE_ET).toBe("50");
  });

  it("keeps the health-check workflow at 7:15", () => {
    expect(config.vars.HEALTH_CHECK_WORKFLOW_FILE).toBe("parkio-daily-health-check.yml");
    expect(config.vars.HEALTH_CHECK_HOUR_ET).toBe("7");
    expect(config.vars.HEALTH_CHECK_MINUTE_ET).toBe("15");
  });

  it("replaces the 6:45 crons with the 6:50 pair and keeps the 7:15 pair", () => {
    expect(config.triggers.crons).toEqual([
      "50 10 * * *",
      "50 11 * * *",
      "15 11 * * *",
      "15 12 * * *",
    ]);
    expect(config.triggers.crons).toEqual([...PUBLISH_CRONS, ...HEALTH_CHECK_CRONS]);
    expect(config.triggers.crons.join("\n")).not.toContain("45 10");
    expect(config.triggers.crons.join("\n")).not.toContain("45 11");
  });
});

describe("purposeForCron", () => {
  it("routes the 6:50 pair to the Daily dispatch and the 7:15 pair to the health check", () => {
    expect(purposeForCron("50 10 * * *")).toBe("dispatch");
    expect(purposeForCron("50 11 * * *")).toBe("dispatch");
    expect(purposeForCron("15 11 * * *")).toBe("alert");
    expect(purposeForCron("15 12 * * *")).toBe("alert");
  });

  it("does not route the removed 6:45 crons", () => {
    expect(purposeForCron("45 10 * * *")).toBeNull();
    expect(purposeForCron("45 11 * * *")).toBeNull();
  });
});

const PUBLISH_CASES = [
  {
    name: "EDT (2026-07-15)",
    fireCron: "50 10 * * *",
    fireIso: "2026-07-15T10:50:00Z",
    skipCron: "50 11 * * *",
    skipIso: "2026-07-15T11:50:00Z",
  },
  {
    name: "EST (2026-01-15)",
    fireCron: "50 11 * * *",
    fireIso: "2026-01-15T11:50:00Z",
    skipCron: "50 10 * * *",
    skipIso: "2026-01-15T10:50:00Z",
  },
  {
    name: "spring-forward (2027-03-14)",
    fireCron: "50 10 * * *",
    fireIso: "2027-03-14T10:50:00Z",
    skipCron: "50 11 * * *",
    skipIso: "2027-03-14T11:50:00Z",
  },
  {
    name: "fall-back (2027-11-07)",
    fireCron: "50 11 * * *",
    fireIso: "2027-11-07T11:50:00Z",
    skipCron: "50 10 * * *",
    skipIso: "2027-11-07T10:50:00Z",
  },
];

const HEALTH_CASES = [
  {
    name: "EDT (2026-07-15)",
    fireCron: "15 11 * * *",
    fireIso: "2026-07-15T11:15:00Z",
    skipCron: "15 12 * * *",
    skipIso: "2026-07-15T12:15:00Z",
  },
  {
    name: "EST (2026-01-15)",
    fireCron: "15 12 * * *",
    fireIso: "2026-01-15T12:15:00Z",
    skipCron: "15 11 * * *",
    skipIso: "2026-01-15T11:15:00Z",
  },
  {
    name: "spring-forward (2027-03-14)",
    fireCron: "15 11 * * *",
    fireIso: "2027-03-14T11:15:00Z",
    skipCron: "15 12 * * *",
    skipIso: "2027-03-14T12:15:00Z",
  },
  {
    name: "fall-back (2027-11-07)",
    fireCron: "15 12 * * *",
    fireIso: "2027-11-07T12:15:00Z",
    skipCron: "15 11 * * *",
    skipIso: "2027-11-07T11:15:00Z",
  },
];

describe("time guard and dispatch routing", () => {
  const originalFetch = globalThis.fetch;
  const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
  const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

  afterEach(() => {
    globalThis.fetch = originalFetch;
    logSpy.mockClear();
    errorSpy.mockClear();
  });

  function loggedText(): string {
    return logSpy.mock.calls.map((call) => JSON.stringify(call)).join("\n");
  }

  it.each(PUBLISH_CASES)(
    "Daily $name: only the cron that is 6:50 America/New_York dispatches parkio-daily-checked.yml",
    async ({ fireCron, fireIso, skipCron, skipIso }) => {
      const env = makeEnv();
      const fired = await runCron(fireCron, fireIso, env);
      expect(fired).toHaveLength(1);
      expect(fired[0].url).toBe(
        "https://api.github.com/repos/tsomers13-ops/Parkio-Website/actions/workflows/parkio-daily-checked.yml/dispatches"
      );
      expect(fired[0].body).toBe(DAILY_BODY);
      expect(JSON.parse(fired[0].body).inputs.publish).toBe("true");
      expect(typeof JSON.parse(fired[0].body).inputs.publish).toBe("string");
      expect(fired[0].body).not.toContain(SECRET_PLACEHOLDER);
      expect(fired[0].authorization).toBe(`Bearer ${SECRET_PLACEHOLDER}`);
      expect(loggedText()).not.toContain("No dispatch");
      expect(loggedText()).not.toContain(SECRET_PLACEHOLDER);

      logSpy.mockClear();
      const skipped = await runCron(skipCron, skipIso, makeEnv());
      expect(skipped).toHaveLength(0);
      const skip = timeGuard(new Date(skipIso), 6, 50, "Parkio Daily", skipCron);
      expect(skip.dispatch).toBe(false);
      if (!skip.dispatch) expect(logSpy).toHaveBeenCalledWith(skip.log);
      expect(loggedText()).toContain(skipCron);
      expect(loggedText()).toContain("No dispatch");
      expect(loggedText()).not.toContain(SECRET_PLACEHOLDER);
    }
  );

  it.each(HEALTH_CASES)(
    "health check $name: only the cron that is 7:15 America/New_York dispatches, with the unchanged body",
    async ({ fireCron, fireIso, skipCron, skipIso }) => {
      const fired = await runCron(fireCron, fireIso, makeEnv());
      expect(fired).toHaveLength(1);
      expect(fired[0].url).toBe(
        "https://api.github.com/repos/tsomers13-ops/Parkio-Website/actions/workflows/parkio-daily-health-check.yml/dispatches"
      );
      expect(fired[0].body).toBe(HEALTH_BODY);
      expect(fired[0].body).not.toContain("publish");
      expect(fired[0].body).not.toContain("inputs");
      expect(fired[0].body).not.toContain(SECRET_PLACEHOLDER);
      expect(loggedText()).not.toContain(SECRET_PLACEHOLDER);

      logSpy.mockClear();
      const skipped = await runCron(skipCron, skipIso, makeEnv());
      expect(skipped).toHaveLength(0);
      const skip = timeGuard(new Date(skipIso), 7, 15, "health-check", skipCron);
      expect(skip.dispatch).toBe(false);
      if (!skip.dispatch) expect(logSpy).toHaveBeenCalledWith(skip.log);
      expect(loggedText()).toContain("No dispatch");
      expect(loggedText()).not.toContain(SECRET_PLACEHOLDER);
      expect(loggedText()).not.toContain("parkio-daily-checked");
    }
  );

  it("a 6:50 cron never calls the health-check workflow, and a 7:15 cron never calls the Daily workflow", async () => {
    const atPublish = await runCron("15 11 * * *", "2026-07-15T10:50:00Z", makeEnv());
    expect(atPublish).toHaveLength(0);
    expect(loggedText()).toContain("No dispatch");

    logSpy.mockClear();
    const atHealth = await runCron("50 10 * * *", "2026-07-15T11:15:00Z", makeEnv());
    expect(atHealth).toHaveLength(0);
    expect(loggedText()).toContain("No dispatch");
  });

  it("the removed 6:45 crons do not dispatch", async () => {
    const edt = await runCron("45 10 * * *", "2026-07-15T10:45:00Z", makeEnv());
    const est = await runCron("45 11 * * *", "2026-01-15T11:45:00Z", makeEnv());
    expect(edt).toHaveLength(0);
    expect(est).toHaveLength(0);
  });
});
