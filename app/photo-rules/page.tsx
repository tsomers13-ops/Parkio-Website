import Link from "next/link";
import { Footer } from "@/components/Footer";
import { LegalLayout, LegalSection } from "@/components/LegalLayout";
import { Navbar } from "@/components/Navbar";

const SUPPORT_EMAIL = "parkio.support@gmail.com";

export const metadata = {
  title: "Photo Rules",
  description:
    "The rules for sharing dish photos in Parkio, and how to report a photo or a person.",
  alternates: { canonical: "/photo-rules" },
};

/**
 * The terms a guest agrees to in the iPhone app before sharing their first
 * photo. Apple's App Review Guideline 1.2 expects apps with user content to
 * have terms with no tolerance for objectionable content or abusive users, a
 * way to report and block, and published contact details.
 */
export default function PhotoRulesPage() {
  return (
    <main className="min-h-screen bg-white">
      <Navbar />
      <LegalLayout
        eyebrow="Community"
        title="Photo Rules"
        intro="Parkio guests can share photos of festival food and drinks so other guests can see what they're ordering. By sharing a photo you agree to these rules."
        updated="December 3, 2026"
      >
        <LegalSection title="What to share">
          <ul className="ml-5 list-disc space-y-1">
            <li>Photos you took yourself of the food or drink on that item&apos;s page.</li>
            <li>The dish should be the subject. Keep other people&apos;s faces out of the shot.</li>
          </ul>
        </LegalSection>

        <LegalSection title="Zero tolerance">
          <p>
            We don&apos;t allow objectionable content or abusive behavior of any kind. That includes
            nudity or sexual content, violence, hate, harassment, anything illegal, photos of other
            people without their permission, personal information, advertising and spam. Photos
            that break these rules are removed, and people who break them can no longer share
            photos.
          </p>
        </LegalSection>

        <LegalSection title="How photos are checked">
          <p>
            New photos are reviewed before other guests can see them. Any guest can report a photo
            from its page, and a reported photo is taken down while we look at it. We aim to review
            reports within 24 hours.
          </p>
        </LegalSection>

        <LegalSection title="Reporting and blocking">
          <p>
            Tap the menu on any photo to report it or to block the person who shared it. Blocking
            hides all of their photos from you straight away. You can also email us about any photo
            at{" "}
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="font-medium text-accent-600 underline-offset-2 hover:underline"
            >
              {SUPPORT_EMAIL}
            </a>
            .
          </p>
        </LegalSection>

        <LegalSection title="Your photos">
          <p>
            You keep ownership of your photos. By sharing one, you let Parkio show it in the app
            and on parkio.info. You can delete your own photo at any time from the item&apos;s page.
            Location and camera details are removed from every photo before it&apos;s stored.
          </p>
        </LegalSection>

        <div className="rounded-2xl border border-ink-100 bg-ink-50/60 px-5 py-4 text-sm text-ink-600">
          See also the{" "}
          <Link href="/privacy" className="font-medium text-ink-900 underline-offset-2 hover:underline">
            Privacy Policy
          </Link>
          .
        </div>
      </LegalLayout>
      <Footer />
    </main>
  );
}
