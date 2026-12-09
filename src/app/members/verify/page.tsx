import type { Metadata } from "next";
import Link from "next/link";
import { confirmEmail } from "@/app/join-actions";
import { db } from "@/lib/db";
import { readVerifyToken } from "@/lib/members";

export const metadata: Metadata = { title: "Confirm your email" };
export const dynamic = "force-dynamic";

function Message({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-md space-y-4">
      <h1 className="text-3xl font-bold">{title}</h1>
      <div className="space-y-3">{children}</div>
      <Link href="/" className="btn-ghost">
        Back to the site
      </Link>
    </div>
  );
}

export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ t?: string; done?: string }> }) {
  const { t, done } = await searchParams;

  if (done === "1") {
    return (
      <Message title="Email confirmed">
        <p>Thank you! Your request is now with our team. We will email you when it is decided.</p>
      </Message>
    );
  }
  if (done === "2") {
    return (
      <Message title="Already in use">
        <p>
          That Gmail address or WhatsApp number already has an account or a request. Please go to log in, and use
          &ldquo;Forgot your password?&rdquo; if you need to.
        </p>
      </Message>
    );
  }

  const expired = (
    <Message title="This link has expired">
      <p>Confirmation links last 48 hours. Please send the join form again and we will email you a new link.</p>
      <Link href="/join" className="btn-primary">
        Go to the join form
      </Link>
    </Message>
  );
  if (done === "0" || !t) return expired;

  const data = readVerifyToken(t);
  const row = data
    ? await db.joinRequest.findUnique({ where: { id: data.id }, select: { status: true, email: true, name: true } })
    : null;
  if (!data || !row || row.email !== data.email) return expired;

  if (row.status === "PENDING" || row.status === "APPROVED") {
    return (
      <Message title="Email already confirmed">
        <p>Your email is already confirmed, so there is nothing more to do. We will email you when your request is decided.</p>
      </Message>
    );
  }
  if (row.status !== "UNVERIFIED") return expired;

  return (
    <div className="mx-auto max-w-md space-y-5">
      <h1 className="text-3xl font-bold">Confirm your email</h1>
      <p>
        Hi {row.name}! Press the button to confirm that <strong>{row.email}</strong> is your address. Your request goes to
        our team only after you do.
      </p>
      <form action={confirmEmail.bind(null, t)}>
        <button className="btn-primary">Yes, confirm my email</button>
      </form>
      <p className="text-sm text-muted">If you did not ask to join, just close this page and nothing will happen.</p>
    </div>
  );
}
