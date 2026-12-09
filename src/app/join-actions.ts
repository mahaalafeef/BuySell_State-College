"use server";

import { headers } from "next/headers";
import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { emailApproved, emailConfirmAddress, emailEnabled, notifyAdminJoin } from "@/lib/email";
import { canonicalGmail } from "@/lib/emailAddress";
import { BAN_REASON, JOIN_REQUIRES_PROOF, JOIN_ROLES, MAX_PROOF_BYTES } from "@/lib/join";
import { memberLink, readVerifyToken, setRequestCookie, verifyLink } from "@/lib/members";
import { checkLimit, ipHash, recordEvent } from "@/lib/ratelimit";
import { isAdmin } from "@/lib/session";
import { normalizeWhatsapp } from "@/lib/whatsapp";

export type JoinState =
  | {
      ok?: boolean;
      path?: string;
      error?: string;
      fieldErrors?: Record<string, string>;
      // This WhatsApp number already has an account, or a request that is still being reviewed
      exists?: "account" | "pending";
      number?: string;
      // The personal link was emailed to this Gmail address (so it is not shown on screen)
      emailed?: boolean;
      email?: string;
    }
  | undefined;

/** Public: someone asks to join the group. */
export async function submitJoin(fd: FormData): Promise<JoinState> {
  if (String(fd.get("website") ?? "") !== "") return { ok: true }; // spam trap

  const name = String(fd.get("name") ?? "").trim().slice(0, 100);
  const whatsappRaw = String(fd.get("whatsapp") ?? "").trim();
  const emailRaw = String(fd.get("email") ?? "").trim();
  const role = String(fd.get("role") ?? "");
  const note = String(fd.get("note") ?? "").trim().slice(0, 500);
  const consent = fd.get("consent") === "on";
  const proof = fd.get("proof");

  const fieldErrors: Record<string, string> = {};
  if (name.length < 2) fieldErrors.name = "Please enter your name.";
  const whatsapp = normalizeWhatsapp(whatsappRaw);
  if (!whatsapp) fieldErrors.whatsapp = "Enter your WhatsApp number with country code (+1 555 123 4567), or your WhatsApp username.";
  const email = canonicalGmail(emailRaw);
  if (!email) fieldErrors.email = "Enter your Gmail address (like name@gmail.com).";
  if (!(JOIN_ROLES as readonly string[]).includes(role)) fieldErrors.role = "Choose one.";
  if (!consent) fieldErrors.consent = "Please tick the box to continue.";

  let bytes: Uint8Array<ArrayBuffer> | null = null;
  if (!JOIN_REQUIRES_PROOF) {
    // Proof photos are switched off: ignore any file that was sent
  } else if (!(proof instanceof File) || proof.size === 0) {
    fieldErrors.proof = "Please add a photo of your proof.";
  } else if (proof.type !== "image/jpeg") {
    fieldErrors.proof = "Please choose a photo again. We convert it automatically.";
  } else if (proof.size > MAX_PROOF_BYTES) {
    fieldErrors.proof = "That photo is too large. Try a smaller one.";
  } else {
    bytes = new Uint8Array(await proof.arrayBuffer());
  }

  if (Object.keys(fieldErrors).length > 0 || !whatsapp || !email || (JOIN_REQUIRES_PROOF && !bytes)) {
    return { error: "Please fix the highlighted fields.", fieldErrors };
  }

  // Without a working email service we can't confirm anyone's address, so sign-ups wait until it is set up
  if (!emailEnabled()) {
    return { error: "Sign-up is paused for a moment while our email is being set up. Please try again later." };
  }

  const hash = ipHash(await headers());
  if (await checkLimit("join", hash, 3)) {
    return { error: "You've sent several requests already. Please wait a while before trying again." };
  }
  await recordEvent("join", hash);

  // One account per Gmail address and per WhatsApp number. Someone who already has an account is sent to log in or
  // reset their password, and someone who was banned gets the same quiet "received" answer as before.
  const same = await db.joinRequest.findMany({
    where: { status: { in: ["APPROVED", "PENDING", "BANNED"] }, OR: [{ whatsapp }, { email }] },
    select: { status: true },
  });
  if (same.some((r) => r.status === "BANNED")) return { ok: true };
  if (same.some((r) => r.status === "APPROVED")) return { exists: "account", number: whatsapp, email };
  if (same.some((r) => r.status === "PENDING")) return { exists: "pending", number: whatsapp, email };

  // Throw away sign-ups that were never confirmed
  await db.joinRequest.deleteMany({
    where: { status: "UNVERIFIED", createdAt: { lt: new Date(Date.now() - 7 * 86_400_000) } },
  });

  // Don't flood one inbox with confirmation emails
  const emailKey = createHash("sha256").update(email).digest("hex").slice(0, 32);
  if (await checkLimit("verify", emailKey, 3)) {
    return {
      error:
        "We already sent several confirmation emails to that address. Please check your inbox and spam folder, and try again in an hour.",
    };
  }

  // Save the request as "unconfirmed". The admin does not see it until the owner of that Gmail inbox confirms it,
  // so a made-up or someone else's address can never get a request in front of you.
  const waiting = await db.joinRequest.findFirst({ where: { email, status: "UNVERIFIED" }, select: { id: true } });
  const saved = waiting
    ? await db.joinRequest.update({
        where: { id: waiting.id },
        data: { name, whatsapp, role, note: note || null },
        select: { id: true },
      })
    : await db.joinRequest.create({
        data: { name, whatsapp, email, role, note: note || null, status: "UNVERIFIED", proof: bytes, hasProof: bytes !== null },
        select: { id: true },
      });

  await recordEvent("verify", emailKey);
  const sent = await emailConfirmAddress({ to: email, name, link: verifyLink(saved.id, email) });
  if (!sent) {
    return { error: "We couldn't send the confirmation email just now. Please check the address and try again in a few minutes." };
  }

  await setRequestCookie(saved.id); // lets this browser show "please confirm your email"
  return { ok: true, emailed: true, email };
}

/**
 * The owner of the inbox presses "Confirm my email". Only now does the request reach the admin.
 * (It is a button, not just opening the link, so an email scanner that opens links can't confirm by accident.)
 */
export async function confirmEmail(token: string) {
  const data = readVerifyToken(token);
  if (!data) return redirect("/members/verify?done=0");

  const row = await db.joinRequest.findUnique({
    where: { id: data.id },
    select: { id: true, name: true, role: true, email: true, whatsapp: true, status: true },
  });
  if (!row || row.email !== data.email) return redirect("/members/verify?done=0");
  if (row.status === "PENDING" || row.status === "APPROVED") return redirect("/members/verify?done=1"); // already confirmed
  if (row.status !== "UNVERIFIED") return redirect("/members/verify?done=0");

  // Someone may have taken this address or number while the email was waiting
  const clash = await db.joinRequest.count({
    where: {
      id: { not: row.id },
      status: { in: ["APPROVED", "PENDING", "BANNED"] },
      OR: [{ whatsapp: row.whatsapp }, { email: row.email }],
    },
  });
  if (clash > 0) return redirect("/members/verify?done=2");

  await db.joinRequest.update({ where: { id: row.id }, data: { status: "PENDING", emailVerifiedAt: new Date() } });
  await notifyAdminJoin({ name: row.name, role: row.role });
  refresh();
  redirect("/members/verify?done=1");
}

/* ---------------- Admin ---------------- */

async function requireAdmin() {
  if (!(await isAdmin())) redirect("/admin/login");
}

function refresh() {
  revalidatePath("/admin/join");
  revalidatePath("/admin/sellers");
  revalidatePath("/admin/resets");
  revalidatePath("/admin");
  revalidatePath("/");
  revalidatePath("/housing");
}

// Deciding a request also deletes the proof photo, so we keep as little personal data as possible.

export async function approveJoin(id: string) {
  await requireAdmin();
  // A number can only have one account. If this one already has one, this request is closed instead of approved.
  const row = await db.joinRequest.findUnique({
    where: { id },
    select: { whatsapp: true, email: true, emailVerifiedAt: true },
  });
  if (!row) return;
  if (row.email && !row.emailVerifiedAt) return; // never approve an address nobody has confirmed
  const other = await db.joinRequest.count({ where: { whatsapp: row.whatsapp, status: "APPROVED", id: { not: id } } });
  if (other > 0) {
    await db.joinRequest.update({
      where: { id },
      data: {
        status: "REJECTED",
        proof: null,
        hasProof: false,
        decidedAt: new Date(),
        decidedNote: "This WhatsApp number already has an account",
      },
    });
    refresh();
    return;
  }
  const approved = await db.joinRequest.update({
    where: { id },
    data: { status: "APPROVED", proof: null, hasProof: false, decidedAt: new Date(), decidedNote: null },
    select: { id: true, name: true, email: true },
  });
  // Email them the link to choose a password. (If there is no email on file, or email isn't working, the admin
  // can still send the link on WhatsApp from the Approved list.)
  if (approved.email) await emailApproved({ to: approved.email, name: approved.name, link: memberLink(approved.id) });
  refresh();
}

export async function rejectJoin(id: string, fd: FormData) {
  await requireAdmin();
  const reason = String(fd.get("reason") ?? "").trim().slice(0, 300);
  await db.joinRequest.update({
    where: { id },
    data: { status: "REJECTED", proof: null, hasProof: false, decidedAt: new Date(), decidedNote: reason || null },
  });
  refresh();
}

/** Removes an approved member's access to the site. */
export async function revokeJoin(id: string) {
  await requireAdmin();
  await db.joinRequest.update({
    where: { id },
    data: { status: "REJECTED", decidedNote: "Access removed", decidedAt: new Date() },
  });
  refresh();
}

/**
 * Bans a member. They are logged out at once and can't log back in or apply again with the same number,
 * and all their live listings are hidden. Unbanning puts those listings back in the review list.
 */
export async function banMember(id: string, fd: FormData) {
  await requireAdmin();
  const row = await db.joinRequest.findUnique({ where: { id }, select: { status: true } });
  if (row?.status !== "APPROVED") return;
  const reason = String(fd.get("reason") ?? "").trim().slice(0, 300);
  await db.joinRequest.update({ where: { id }, data: { status: "BANNED", decidedNote: reason || "Banned" } });
  await db.listing.updateMany({
    where: { ownerId: id, status: { in: ["PENDING", "APPROVED", "SALE_PENDING"] } },
    data: { status: "REJECTED", rejectionReason: BAN_REASON },
  });
  refresh();
}

export async function unbanMember(id: string) {
  await requireAdmin();
  const row = await db.joinRequest.findUnique({ where: { id }, select: { status: true } });
  if (row?.status !== "BANNED") return;
  await db.joinRequest.update({ where: { id }, data: { status: "APPROVED", decidedNote: null } });
  // Their hidden listings go back to "awaiting approval", so nothing goes live without a look
  await db.listing.updateMany({
    where: { ownerId: id, status: "REJECTED", rejectionReason: BAN_REASON },
    data: { status: "PENDING", rejectionReason: null },
  });
  refresh();
}

/** Clears a member's password, so their personal link lets them choose a new one. */
export async function resetMemberPassword(id: string) {
  await requireAdmin();
  await db.joinRequest.update({
    where: { id },
    data: { passwordHash: null, failedAttempts: 0, lockedUntil: null, resetRequestedAt: null },
  });
  refresh();
}

/** Closes a password reset request without changing anything (for example, if it wasn't the member). */
export async function dismissReset(id: string) {
  await requireAdmin();
  await db.joinRequest.update({ where: { id }, data: { resetRequestedAt: null } });
  refresh();
}

export async function deleteJoin(id: string) {
  await requireAdmin();
  await db.joinRequest.delete({ where: { id } });
  refresh();
}
