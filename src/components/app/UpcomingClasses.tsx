import Link from "next/link";
import { CalendarDays } from "lucide-react";
import { nextClassFor, upcomingClassesFor } from "@/lib/admin/classes";

/**
 * "Coming up" on Home, under the Next class card (6 Dec 2026): the classes of
 * the student's batches over the next two weeks, soonest first, without the
 * one the card already shows. Nothing at all for a student in no batch, or
 * when nothing else is on the timetable.
 */
export default async function UpcomingClasses({ uid }: { uid: string }) {
  const next = await nextClassFor(uid);
  const rows = await upcomingClassesFor(uid, next?.id);
  if (!rows.length) return null;

  return (
    <section className="up" aria-label="Classes coming up">
      <span className="up__head">
        <CalendarDays size={14} aria-hidden="true" /> Coming up
      </span>
      <ul className="up__list">
        {rows.map((c) => (
          <li key={c.id}>
            <Link href={`/app/class/${c.id}`} className="up__row">
              <span className="up__day">{fmt(c.starts_at, { weekday: "short", day: "numeric", month: "short" })}</span>
              <span className="up__what">
                <span className="up__title">{c.title}</span>
                <span className="up__when">
                  {fmt(c.starts_at, { hour: "numeric", minute: "2-digit", hour12: true })}
                  {c.subject ? ` · ${c.subject}` : ""} · {c.minutes} min
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

const fmt = (at: Date, o: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", ...o }).format(new Date(at));
