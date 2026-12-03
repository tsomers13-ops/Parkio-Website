"use client";

/**
 * The reviewer's queue of guest dish photos (app/admin/photos/).
 *
 * The review token is typed in once per browser tab and kept in
 * sessionStorage only, never in a cookie or localStorage, so closing the tab
 * forgets it. Images are fetched with the token and shown from object URLs,
 * because an <img> tag cannot send an Authorization header and photos that
 * aren't live are not served without it.
 */

import { useCallback, useEffect, useState } from "react";

interface ReviewPhoto {
  id: string;
  itemLabel: string;
  uploaderKey: string;
  status: "pending" | "live" | "hidden";
  reportCount: number;
  reports: Array<{ reason: string; createdAt: string }>;
  createdAt: string;
}

const TOKEN_KEY = "parkio-photo-review-token";
const REASONS: Record<string, string> = {
  inappropriate: "Inappropriate",
  not_this_item: "Not this item",
  spam: "Spam",
  abusive: "Abusive person",
  other: "Other",
};

function readToken(): string {
  try {
    return sessionStorage.getItem(TOKEN_KEY) ?? "";
  } catch {
    return "";
  }
}

function ReviewImage({ id, token }: { id: string; token: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let url: string | null = null;
    let cancelled = false;
    fetch(`/api/festival-photos/photo/${id}/full/`, {
      headers: { authorization: `Bearer ${token}` },
    })
      .then((r) => (r.ok ? r.blob() : null))
      .then((blob) => {
        if (!blob || cancelled) return;
        url = URL.createObjectURL(blob);
        setSrc(url);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, token]);
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="Guest photo under review" className="h-64 w-full rounded-2xl object-cover" />
  ) : (
    <div className="flex h-64 w-full items-center justify-center rounded-2xl bg-ink-100 text-sm text-ink-500">
      Loading photo…
    </div>
  );
}

export function PhotoReviewQueue() {
  const [token, setToken] = useState("");
  const [draft, setDraft] = useState("");
  const [photos, setPhotos] = useState<ReviewPhoto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => setToken(readToken()), []);

  const load = useCallback(async (t: string) => {
    setError(null);
    const r = await fetch("/api/festival-photos/review/", {
      headers: { authorization: `Bearer ${t}` },
      cache: "no-store",
    });
    if (r.status === 404) {
      setError("That token wasn't accepted.");
      setPhotos(null);
      return;
    }
    if (!r.ok) {
      setError("The review queue couldn't be loaded. Try again in a minute.");
      return;
    }
    setPhotos(((await r.json()) as { photos: ReviewPhoto[] }).photos);
  }, []);

  useEffect(() => {
    if (token) void load(token);
  }, [token, load]);

  async function act(id: string, action: "approve" | "hide" | "delete" | "ban") {
    if (action === "ban" && !window.confirm("Hide everything this person posted and stop them posting photos?")) return;
    if (action === "delete" && !window.confirm("Delete this photo for good?")) return;
    setBusy(id);
    const r = await fetch(`/api/festival-photos/review/${id}/`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ action }),
    });
    setBusy(null);
    if (!r.ok) {
      setError("That action didn't go through. Reload and try again.");
      return;
    }
    await load(token);
  }

  if (!token) {
    return (
      <form
        className="mt-8 flex max-w-md gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          try {
            sessionStorage.setItem(TOKEN_KEY, draft);
          } catch {
            /* the token still works for this page view */
          }
          setToken(draft);
        }}
      >
        <input
          type="password"
          autoComplete="off"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Review token"
          className="flex-1 rounded-full border border-ink-200 px-4 py-2 text-sm"
        />
        <button type="submit" className="rounded-full bg-ink-900 px-4 py-2 text-sm font-medium text-white">
          Open
        </button>
      </form>
    );
  }

  return (
    <div className="mt-8">
      {error && <p className="mb-4 text-sm text-red-600">{error}</p>}
      {photos === null && !error && <p className="text-sm text-ink-500">Loading…</p>}
      {photos !== null && photos.length === 0 && (
        <p className="text-sm text-ink-500">Nothing to review right now.</p>
      )}
      <div className="grid gap-6 sm:grid-cols-2">
        {photos?.map((p) => (
          <div key={p.id} className="rounded-3xl border border-ink-100 p-4 shadow-soft">
            <ReviewImage id={p.id} token={token} />
            <div className="mt-3 text-sm font-semibold text-ink-900">{p.itemLabel}</div>
            <div className="mt-1 text-xs text-ink-500">
              {p.status === "pending" ? "Waiting for approval" : p.status === "live" ? "Live" : "Taken down"}
              {" · "}sent {p.createdAt.replace("T", " ").replace("Z", " UTC")}
              {" · "}sender {p.uploaderKey}
            </div>
            {p.reports.length > 0 && (
              <div className="mt-1 text-xs text-red-600">
                Reported: {p.reports.map((r) => REASONS[r.reason] ?? r.reason).join(", ")}
              </div>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              {(["approve", "hide", "delete", "ban"] as const).map((a) => (
                <button
                  key={a}
                  type="button"
                  disabled={busy === p.id}
                  onClick={() => void act(p.id, a)}
                  className={
                    a === "approve"
                      ? "rounded-full bg-ink-900 px-3 py-1.5 text-xs font-medium text-white"
                      : "rounded-full border border-ink-200 px-3 py-1.5 text-xs font-medium text-ink-900"
                  }
                >
                  {a === "approve" ? "Approve" : a === "hide" ? "Hide" : a === "delete" ? "Delete" : "Ban sender"}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
