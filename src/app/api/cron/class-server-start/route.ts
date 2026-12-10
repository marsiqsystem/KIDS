import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { startClassServer } from "@/lib/live/class-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Bring the class server up for the day (src/lib/live/class-server.ts).
 *
 * vercel.json runs this at 02:30 UTC = 8:00 am IST. On the Hobby plan Vercel
 * may fire it any time in that hour, and the server takes about 30 minutes to
 * boot from its snapshot, so it is ready by about 9:30 at the latest: classes
 * begin at 10. Starting twice does nothing.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  if (!secret) return NextResponse.json({ error: "CRON_SECRET is not set" }, { status: 503 });

  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  if (given.length !== want.length || !timingSafeEqual(given, want)) {
    return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  }

  try {
    const started = await startClassServer("system", "morning");
    return NextResponse.json(started, { status: started.ok ? 200 : 500 });
  } catch (err) {
    console.error("Morning class server start failed.", err);
    return NextResponse.json({ error: String(err) }, { status: 502 });
  }
}
