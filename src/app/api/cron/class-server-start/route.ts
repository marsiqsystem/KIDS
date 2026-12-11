import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { startClassServer } from "@/lib/live/class-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Bring the class server up for the day (src/lib/live/class-server.ts).
 *
 * vercel.json runs this at 01:30 UTC = 7:00 am IST. On the Hobby plan Vercel
 * may fire it any time in that hour, and the server takes about 30 minutes to
 * boot from its snapshot, so it is ready by about 8:30 at the latest: classes
 * begin at 10. Starting twice does nothing.
 *
 * 11 Dec: the one 7:00 call hit a connect timeout to api.vultr.com, gave up,
 * and nobody knew until a noon class found the server off. So: try up to six
 * times, 40 s apart, and vercel.json calls this again at 7:30 and 8:00.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  if (!secret) return NextResponse.json({ error: "CRON_SECRET is not set" }, { status: 503 });

  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  if (given.length !== want.length || !timingSafeEqual(given, want)) {
    return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  }

  let last = "";
  for (let attempt = 1; attempt <= 6; attempt++) {
    try {
      const started = await startClassServer("system", "morning");
      if (started.ok) return NextResponse.json({ ...started, attempt });
      // A real "no" (no snapshot, IP taken): retrying will not change it.
      console.error("Morning class server start refused.", started.why);
      return NextResponse.json(started, { status: 500 });
    } catch (err) {
      last = String(err);
      console.error(`Morning class server start failed (try ${attempt} of 6).`, err);
    }
    if (attempt < 6) await new Promise((r) => setTimeout(r, 40_000));
  }
  return NextResponse.json({ error: last }, { status: 502 });
}
