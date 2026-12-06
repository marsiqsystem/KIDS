import { sql } from "@/lib/exam/db";
import { sendToBatch, pushConfigured } from "@/lib/app/push";
import { logAdminEvent } from "@/lib/admin/staff";

/**
 * Notifications about classes BEFORE they start (6 Dec 2026).
 *
 * Until now a batch heard about a class only when the teacher opened the room
 * ("Your class has started") - nothing when it was put on the timetable and
 * nothing on the day. Three moments are added, and no more, because a phone
 * that rings for everything is a phone that gets its notifications switched
 * off:
 *
 *   1. Scheduled - when the office adds a class at least 30 minutes ahead.
 *      (Closer than that, the "has started" push is about to follow anyway.)
 *   2. Today     - one morning reminder for each class on today's timetable,
 *      sent by the daily job /api/cron/class-reminders (vercel.json).
 *   3. Called off - when a class that was announced is cancelled before it
 *      opened, so nobody waits in front of a room that will not open.
 *
 * All of them are logged in admin_events. The morning reminder checks that log
 * before sending, so running the job twice never rings a phone twice.
 */

const IST = "Asia/Kolkata";
const istDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: IST }).format(d);
const istTime = (d: Date) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: IST, hour: "numeric", minute: "2-digit", hour12: true })
    .format(d)
    .replace(/\s?(am|pm)$/i, (m) => ` ${m.trim().toLowerCase()}`);

/** "today at 5:30 pm", "tomorrow at 5:30 pm", "Monday 8 December at 5:30 pm". */
export function whenInWords(at: Date, now: Date = new Date()): string {
  const day = istDay(at);
  if (day === istDay(now)) return `today at ${istTime(at)}`;
  if (day === istDay(new Date(now.getTime() + 86_400_000))) return `tomorrow at ${istTime(at)}`;
  const date = new Intl.DateTimeFormat("en-GB", { timeZone: IST, weekday: "long", day: "numeric", month: "long" }).format(at);
  return `${date} at ${istTime(at)}`;
}

const AHEAD_MS = 30 * 60 * 1000;

/** 1. A class was put on the timetable. Never throws: the class exists either way. */
export async function announceNewClass(c: { id: string; batchId: string; title: string; startsAt: Date }, by: string) {
  if (!pushConfigured() || c.startsAt.getTime() - Date.now() < AHEAD_MS) return;
  try {
    const sent = await sendToBatch(c.batchId, {
      title: `New class: ${c.title}`,
      body: `${capital(whenInWords(c.startsAt))}. The room opens when your teacher opens it.`,
      path: `/app/class/${c.id}`,
    });
    await logAdminEvent(by, "class_announced", { kind: "batch", id: c.batchId }, { class_id: c.id, sent });
  } catch (err) {
    console.error(`Push: could not announce new class ${c.id}.`, err);
  }
}

/** 3. A class that had not opened was called off. Never throws. */
export async function announceCalledOff(classId: string, by: string) {
  if (!pushConfigured()) return;
  try {
    const rows = (await sql`
      select batch_id::text, title, starts_at from admin_classes
       where id = ${classId}::bigint and started_at is null and starts_at > now() - interval '1 hour'
         and exists (
           select 1 from admin_events e
            where e.action in ('class_announced', 'class_reminded') and e.detail->>'class_id' = ${classId}
         )
    `) as { batch_id: string; title: string; starts_at: Date }[];
    const c = rows[0];
    if (!c) return;
    const sent = await sendToBatch(c.batch_id, {
      title: `Class called off: ${c.title}`,
      body: `The class ${whenInWords(new Date(c.starts_at))} will not happen.`,
      path: "/app",
    });
    await logAdminEvent(by, "class_calloff_announced", { kind: "batch", id: c.batch_id }, { class_id: classId, sent });
  } catch (err) {
    console.error(`Push: could not announce call-off of class ${classId}.`, err);
  }
}

/**
 * 2. This morning's reminders: every class on today's timetable (IST) that is
 * not cancelled, not yet open and still ahead, once each.
 */
export async function remindTodaysClasses(): Promise<{ classId: string; sent: number }[]> {
  if (!pushConfigured()) return [];
  const today = istDay(new Date());
  const due = (await sql`
    select c.id::text, c.batch_id::text, c.title, c.starts_at
      from admin_classes c
     where (c.starts_at at time zone 'Asia/Kolkata')::date = ${today}::date
       and c.cancelled_at is null and c.started_at is null and c.ended_at is null
       and c.starts_at > now()
       and not exists (
         select 1 from admin_events e
          where e.action = 'class_reminded' and e.detail->>'class_id' = c.id::text
       )
     order by c.starts_at
  `) as { id: string; batch_id: string; title: string; starts_at: Date }[];

  const out: { classId: string; sent: number }[] = [];
  for (const c of due) {
    // Logged FIRST: if the push then fails half way, a rerun must still not
    // ring the half that did get it.
    await logAdminEvent("system", "class_reminded", { kind: "batch", id: c.batch_id }, { class_id: c.id });
    let sent = 0;
    try {
      sent = await sendToBatch(c.batch_id, {
        title: `Class today: ${c.title}`,
        body: `${capital(whenInWords(new Date(c.starts_at)))}. Keep the app open a few minutes before.`,
        path: `/app/class/${c.id}`,
      });
    } catch (err) {
      console.error(`Push: could not remind class ${c.id}.`, err);
    }
    out.push({ classId: c.id, sent });
  }
  return out;
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
