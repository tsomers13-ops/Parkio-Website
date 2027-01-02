import { PhotoReviewQueue } from "@/components/PhotoReviewQueue";

/**
 * Private review page for guest dish photos. Not linked from anywhere, not in
 * the sitemap, kept out of search, and useless without the review token: the
 * page itself holds no data, it only calls the reviewer-only API.
 */
export const metadata = {
  title: "Photo review",
  robots: { index: false, follow: false },
};

export default function PhotoReviewPage() {
  return (
    <main className="min-h-screen bg-white px-4 py-10 sm:px-8">
      <div className="mx-auto max-w-5xl">
        <h1 className="text-2xl font-semibold tracking-tight text-ink-900">Photo review</h1>
        <p className="mt-2 text-sm text-ink-500">
          Guest dish photos waiting for approval or reported by other guests.
        </p>
        <PhotoReviewQueue />
      </div>
    </main>
  );
}
