import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { remindTodaysClasses } from "@/lib/admin/class-notices";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The morning reminder for today's classes, run once a day by Vercel Cron
 * (vercel.json: 02:00 UTC = 7:30 am IST; on the Hobby plan Vercel may run it
 * any time within that hour).
 *
 * Vercel sends `Authorization: Bearer <CRON_SECRET>` when the CRON_SECRET
 * environment variable is set. Without it this route refuses everyone: it
 * rings phones. And it is idempotent anyway - each class is reminded once,
 * checked against admin_events (src/lib/admin/class-notices.ts).
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  if (!secret) return NextResponse.json({ error: "CRON_SECRET is not set" }, { status: 503 });

  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  if (given.length !== want.length || !timingSafeEqual(given, want)) {
    return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  }

  const reminded = await remindTodaysClasses();
  return NextResponse.json({ ok: true, reminded });
}
