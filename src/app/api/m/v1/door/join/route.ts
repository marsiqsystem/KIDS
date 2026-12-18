import { NextRequest } from "next/server";
import { json } from "@/lib/app/mobile-api";
import { askByLink } from "@/lib/app/handoff";
import { readDeviceId } from "@/lib/app/devices";
import { uidFromJoinCode } from "@/lib/app/join-link";
import { findStudent } from "@/lib/exam/db";
import { findAccount, logAppEvent } from "@/lib/app/accounts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The family's own link, in the app (src/lib/app/join-link.ts).
 *
 * POST { code, look: true }          → { ok: true, uid, name, onApp }   (the Join screen)
 * POST { code, deviceId }            → { ok: true, uid } | { ok: false, reason, message }
 *
 * Joining files a request from this phone; the office approves in the Claims
 * tab and the phone signs itself in (useDoorWatch → /door/open), with no
 * password to choose.
 */
const SAY = {
  bad_link: "This link is not right. Ask the KIDS office to send it again.",
  no_device: "Close the app fully and tap the link again.",
  on_app: "You are already on the app. Sign in with your User ID and password, or ask the KIDS office.",
} as const;

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}));
  const uid = uidFromJoinCode(String(body?.code ?? ""));
  if (!uid) return json({ ok: false, reason: "bad_link", message: SAY.bad_link });

  if (body?.look) {
    const student = await findStudent(uid);
    if (!student || student.is_demo) return json({ ok: false, reason: "bad_link", message: SAY.bad_link });
    await logAppEvent(uid, "join_link", { at: "app" });
    return json({ ok: true, uid, name: student.name, onApp: Boolean(await findAccount(uid)) });
  }

  const asked = await askByLink(uid, readDeviceId(body?.deviceId ?? null));
  if (!asked.ok) return json({ ok: false, reason: asked.reason, message: SAY[asked.reason] });
  return json({ ok: true, uid });
}
