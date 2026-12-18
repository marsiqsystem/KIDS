import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * A family's own link into the app — www.kidskolkata.org/j/<code>.
 *
 * Umar, 19 Dec 2026: before the 3 Jan exam, the office sends every Phase 1
 * child who is not on the app a link of their own. Tapping it opens the app on
 * one screen with the child's User ID already there and one button, Join. That
 * files a request from that phone; the office approves it in the Claims tab and
 * the phone signs itself in with no password (src/lib/app/handoff.ts).
 *
 *   code = <9-digit UID><10 chars of HMAC-SHA256(KIDS_APP_SECRET, "join:v1:"+uid)>
 *
 * The signature is what lets the office approve without matching names by eye:
 * a code that verifies was made here, for this child, and sent to the family
 * phone on the register. It is NOT the admit-card QR token (src/lib/qr-token.ts)
 * — those are printed and cannot be withdrawn; this one can be, by changing the
 * "v1" label.
 *
 * 10 base64url characters = 60 bits. Guessing one is not a way in anyway: a
 * correct code only files a request that a person still has to approve.
 */
const MAC_CHARS = 10;

function secret(): string {
  const value = process.env.KIDS_APP_SECRET?.trim();
  if (!value) throw new Error("KIDS_APP_SECRET is not set — join links cannot be signed.");
  return value;
}

function mac(uid: string): string {
  return createHmac("sha256", secret()).update(`join:v1:${uid}`).digest("base64url").slice(0, MAC_CHARS);
}

export function joinCode(uid: string): string {
  return `${uid}${mac(uid)}`;
}

export function joinUrl(uid: string): string {
  return `https://www.kidskolkata.org/j/${joinCode(uid)}`;
}

/** The UID a code was made for, or null when it was not made here. */
export function uidFromJoinCode(code: string): string | null {
  const m = /^(\d{9})([A-Za-z0-9_-]{10})$/.exec(String(code ?? "").trim());
  if (!m) return null;
  const expected = Buffer.from(mac(m[1]), "ascii");
  const given = Buffer.from(m[2], "ascii");
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  return m[1];
}
