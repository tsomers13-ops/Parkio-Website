import Link from "next/link";
import { Footer } from "@/components/Footer";
import { LegalLayout, LegalSection } from "@/components/LegalLayout";
import { Navbar } from "@/components/Navbar";

const SUPPORT_EMAIL = "parkio.support@gmail.com";

export const metadata = {
  title: "Privacy Policy",
  description:
    "How Parkio handles your information, including star ratings and location.",
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  return (
    <main className="min-h-screen bg-white">
      <Navbar />
      <LegalLayout
        eyebrow="Legal"
        title="Privacy Policy"
        intro={`This Privacy Policy describes how Parkio ("we", "our", or "us") handles your information.`}
        updated="January 1, 2027"
      >
        <LegalSection title="Information we collect">
          <p>
            We do not collect personal information such as your name, email,
            or account details.
          </p>
          <p>The app may process limited data locally on your device, such as:</p>
          <ul className="ml-5 list-disc space-y-1">
            <li>Ride selections</li>
            <li>App usage preferences</li>
          </ul>
        </LegalSection>

        <LegalSection title="Ratings">
          <p>
            If you rate a ride, restaurant or festival item, the app sends your
            star scores to Parkio with a random ID created for your device. We
            use them to show average ratings and to let you change yours. We
            don&apos;t ask for your name or email, and other guests see only the
            average and the number of ratings.
          </p>
          <p>
            You can remove ride and festival ratings in the app. Restaurant
            ratings can be changed in the app but not removed there. To have one
            deleted, email{" "}
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="font-medium text-accent-600 underline-offset-2 hover:underline"
            >
              {SUPPORT_EMAIL}
            </a>{" "}
            with the restaurant, your stars and about when you gave them.
            Ratings are kept until you remove them or we delete them.
          </p>
        </LegalSection>

        <LegalSection title="Private ratings from earlier versions">
          <p>
            Before version 1.0.10, some star ratings were kept only on your
            phone. If you still have any, version 1.0.10 asks once whether to
            share them and sends them only if you agree.
          </p>
          <p>
            Version 1.0.9 sent festival star ratings saved in an earlier version
            without asking first. You can remove those in the app under Profile,
            Past festivals.
          </p>
        </LegalSection>

        <LegalSection title="Your IP address">
          <p>
            Your IP address is used for a moment to limit repeated requests. We
            don&apos;t store it.
          </p>
        </LegalSection>

        <LegalSection title="Location">
          <p>
            Your location is used on your phone to show where you are on the map
            and how far away things are. If you ask for a walking route, your
            location is sent to Apple Maps to work it out. Parkio doesn&apos;t
            receive or store it.
          </p>
        </LegalSection>

        <LegalSection title="On your phone only">
          <p>
            Ride logs, My Day plans, notes, photos, wishes and favorites stay on
            your device.
          </p>
        </LegalSection>

        <LegalSection title="Shared ratings and photos">
          <p>
            If you rate a restaurant, ride or festival item for other guests, or share a photo of a
            festival dish, the app sends it to Parkio with an anonymous ID created on your device.
            That ID isn&apos;t linked to your name, email, Apple ID or contacts.
          </p>
          <p>
            Photos are resized on your device, and location and camera details are removed before a
            photo leaves your phone and again before we store it. Shared photos and ratings are
            shown to everyone using Parkio. You can delete your own photos at any time, and photos
            are covered by our{" "}
            <Link href="/photo-rules" className="font-medium text-accent-600 underline-offset-2 hover:underline">
              Photo Rules
            </Link>
            .
          </p>
        </LegalSection>

        <LegalSection title="How we use information">
          <p>Any data used by the app is used solely to:</p>
          <ul className="ml-5 list-disc space-y-1">
            <li>Provide ride recommendations</li>
            <li>Improve your in-app experience</li>
            <li>Show average ratings and let you change yours</li>
          </ul>
        </LegalSection>

        <LegalSection title="Data sharing">
          <p>
            We do not sell, trade, or share your personal information with
            third parties.
          </p>
        </LegalSection>

        <LegalSection title="Third-party services">
          <p>
            The app may use third-party data sources to retrieve ride wait
            times. These services may have their own privacy policies.
          </p>
        </LegalSection>

        <LegalSection title="Data security">
          <p>
            We take reasonable measures to protect your information. However,
            no method of transmission or storage is 100% secure.
          </p>
        </LegalSection>

        <LegalSection title="Children's privacy">
          <p>
            This app does not knowingly collect personal data from children.
          </p>
        </LegalSection>

        <LegalSection title="Changes to this policy">
          <p>We may update this Privacy Policy from time to time.</p>
        </LegalSection>

        <LegalSection title="Contact us">
          <p>
            If you have questions, contact us at:{" "}
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="font-medium text-accent-600 underline-offset-2 hover:underline"
            >
              {SUPPORT_EMAIL}
            </a>
          </p>
        </LegalSection>

        <div className="rounded-2xl border border-ink-100 bg-ink-50/60 px-5 py-4 text-sm text-ink-600">
          Looking for{" "}
          <Link
            href="/support"
            className="font-medium text-ink-900 underline-offset-2 hover:underline"
          >
            Support
          </Link>
          ?
        </div>
      </LegalLayout>
      <Footer />
    </main>
  );
}
