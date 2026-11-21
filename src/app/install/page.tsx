import type { Metadata } from "next";
import Link from "next/link";
import { InstallButton } from "@/components/InstallButton";
import { SITE_NAME } from "@/lib/config";

export const metadata: Metadata = { title: "Get the app" };

export default function InstallPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Get the {SITE_NAME} app</h1>
        <p className="mt-2 text-muted">
          Put {SITE_NAME} on your phone&rsquo;s home screen. It opens full screen like any other app, with its own icon, and there&rsquo;s nothing to download
          from an app store. It&rsquo;s free and uses almost no space.
        </p>
      </div>

      <InstallButton />

      <section className="rounded-lg border border-line bg-white p-5">
        <h2 className="text-xl font-bold">iPhone or iPad</h2>
        <ol className="mt-2 list-decimal space-y-1 pl-5">
          <li>Open this page in <strong>Safari</strong>.</li>
          <li>Tap the <strong>Share</strong> button (the square with an arrow).</li>
          <li>Scroll down and tap <strong>Add to Home Screen</strong>, then <strong>Add</strong>.</li>
        </ol>
        <p className="mt-2 text-sm text-muted">The first time you open the app on an iPhone you will need to log in again.</p>
      </section>

      <section className="rounded-lg border border-line bg-white p-5">
        <h2 className="text-xl font-bold">Android</h2>
        <ol className="mt-2 list-decimal space-y-1 pl-5">
          <li>Open this page in <strong>Chrome</strong>.</li>
          <li>Tap the <strong>Install the app</strong> button above, or the menu (three dots) and then <strong>Install app</strong>.</li>
          <li>Open it from your home screen.</li>
        </ol>
      </section>

      <p className="text-sm">
        <Link href="/" className="underline">
          Back to listings
        </Link>
      </p>
    </div>
  );
}
