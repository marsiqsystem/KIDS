import { NextRequest } from "next/server";
import { json } from "@/lib/app/mobile-api";
import { sql } from "@/lib/exam/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * One step on the way in, from the app's door screens (6 Dec 2026) - see
 * door_steps in src/lib/app/schema.sql. POST { device, attempt, step, detail?, app? }.
 *
 * Open to anyone, because a child who cannot get in has no session. So it
 * takes nothing it could be abused to carry: every field must match a short
 * fixed pattern of codes, never free text, and a typed name or number cannot
 * fit through it. A bad request is dropped and still answered 200: a step log
 * must never be the reason a door screen shows an error.
 */
const ID = /^[0-9a-f]{32}$/;
const ATTEMPT = /^[0-9a-z]{6,24}$/;
const STEP = /^[a-z][a-z0-9_.-]{1,47}$/;
const DETAIL = /^[a-z0-9_.:-]{1,48}$/;
const APP = /^[0-9A-Za-z ._()-]{1,40}$/;

export async function POST(request: NextRequest) {
  const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const device = String(b.device ?? "");
  const attempt = String(b.attempt ?? "");
  const step = String(b.step ?? "");
  const detail = b.detail == null || b.detail === "" ? null : String(b.detail);
  const app = b.app == null || b.app === "" ? null : String(b.app);

  if (!ID.test(device) || !ATTEMPT.test(attempt) || !STEP.test(step)) return json({ ok: true });
  if ((detail !== null && !DETAIL.test(detail)) || (app !== null && !APP.test(app))) return json({ ok: true });

  await sql`
    insert into door_steps (device, attempt, step, detail, app)
    values (${device}, ${attempt}, ${step}, ${detail}, ${app})
  `.catch(() => {});
  return json({ ok: true });
}
