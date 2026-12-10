import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import {
  classServerManaged,
  destroyClassServer,
  snapshotClassServer,
  snapshotStatus,
} from "@/lib/live/class-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Where the class server, once idle in the evening, asks to be put away.
 * Called by scripts/live/kids-idle-stop.sh on the box:
 *
 *   {"action":"snapshot"}                  → {"id": "<snapshot id>"}
 *   {"action":"snapshot-status","id":"…"}  → {"status": "pending" | "complete" | …}
 *   {"action":"destroy"}                   → 200, or 409 {"error": why not}
 *
 * Signed exactly as /api/live/recording is: HMAC-SHA256 of
 * `<unix seconds>.<raw body>` with KIDS_JITSI_SECRET, ten minutes' grace. The
 * Vultr key stays here; the box only ever asks about itself
 * (src/lib/live/class-server.ts).
 */
const SKEW_SECONDS = 600;

function signedBy(secret: string, stamp: string, body: string, given: string): boolean {
  const expected = Buffer.from(createHmac("sha256", secret).update(`${stamp}.${body}`).digest("hex"));
  const got = Buffer.from(given);
  return expected.length === got.length && timingSafeEqual(expected, got);
}

export async function POST(request: Request) {
  const secret = process.env.KIDS_JITSI_SECRET;
  if (!secret || !classServerManaged()) {
    return NextResponse.json({ error: "Class server start/stop is not configured." }, { status: 503 });
  }

  const body = await request.text();
  const stamp = request.headers.get("x-kids-timestamp") ?? "";
  const signature = request.headers.get("x-kids-signature") ?? "";
  if (!/^\d{10}$/.test(stamp) || Math.abs(Date.now() / 1000 - Number(stamp)) > SKEW_SECONDS) {
    return NextResponse.json({ error: "Stale or missing timestamp." }, { status: 401 });
  }
  if (!signedBy(secret, stamp, body, signature)) {
    return NextResponse.json({ error: "Bad signature." }, { status: 401 });
  }

  let input: { action?: string; id?: string };
  try {
    input = JSON.parse(body);
  } catch {
    return NextResponse.json({ error: "Not JSON." }, { status: 400 });
  }

  try {
    if (input.action === "snapshot") {
      const made = await snapshotClassServer();
      return "id" in made
        ? NextResponse.json(made)
        : NextResponse.json({ error: made.why }, { status: 409 });
    }
    if (input.action === "snapshot-status") {
      if (!input.id || !/^[\w-]{8,64}$/.test(input.id)) {
        return NextResponse.json({ error: "Need id." }, { status: 400 });
      }
      return NextResponse.json({ status: await snapshotStatus(input.id) });
    }
    if (input.action === "destroy") {
      const gone = await destroyClassServer();
      return gone.ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: gone.why }, { status: 409 });
    }
    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (err) {
    console.error("Class server request failed.", err);
    return NextResponse.json({ error: "Vultr could not be reached. Retry." }, { status: 502 });
  }
}
