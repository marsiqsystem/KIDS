import { createHmac, timingSafeEqual } from "node:crypto";
import { sql } from "@/lib/exam/db";

/**
 * The classroom's smart board as a second screen of the teacher's class.
 *
 * The teacher's phone, on its stand, is the camera and the microphone. The
 * board joins the SAME room as a silent second participant whose only job is
 * to share its own screen, so students see the board large and the teacher in
 * their tile beside it. The board never signs in: a board in a classroom is
 * used by every teacher, and a password typed on it is a password left on it.
 *
 * Instead the phone shows a six-character code and the board types it. The
 * code is not stored anywhere. It is an HMAC of the class and a ten-minute
 * window, so the server recognises it by recomputing it for each class that
 * is open right now - a handful at most - and a code is dead within twenty
 * minutes of being shown. 31^6 is about 890 million: guessing one of the two
 * live codes of an open class inside that window is not a practical attack.
 */

const ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"; // no 0/O, 1/I
const WINDOW_MS = 10 * 60 * 1000;

function secret(): string {
  // The Jitsi secret already exists only on the server and in this process,
  // and a board code is worth exactly a token for that server.
  const s = process.env.KIDS_JITSI_SECRET ?? "";
  if (!s) throw new Error("The live class server is not configured.");
  return s;
}

function codeFor(classId: string, window: number): string {
  const mac = createHmac("sha256", secret()).update(`board:${classId}:${window}`).digest();
  let out = "";
  for (let i = 0; i < 6; i++) out += ALPHABET[mac[i] % ALPHABET.length];
  return out;
}

/** The code the teacher's phone shows now. Good for 10 to 20 minutes. */
export function boardCode(classId: string): string {
  return codeFor(classId, Math.floor(Date.now() / WINDOW_MS));
}

/** What a typed code becomes once it is cleaned: upper case, no spaces. */
export function cleanCode(typed: string): string {
  return typed.toUpperCase().replace(/[^0-9A-Z]/g, "");
}

export interface BoardClass {
  id: string;
  title: string;
  room: string;
  /** Minutes until the class's scheduled end, plus 30 to run over. */
  minutes_left: number;
}

/**
 * The open class a code belongs to, or null.
 *
 * Only classes that are open now: started, not ended, not cancelled, and
 * started within the last six hours (a class nobody ended is closed by
 * closeOverrunClasses, but this does not depend on that having run).
 */
export async function classForBoardCode(typed: string): Promise<BoardClass | null> {
  const code = cleanCode(typed);
  if (code.length !== 6) return null;

  const open = (await sql`
    select id::text, title, room,
           (extract(epoch from greatest(starts_at, started_at)
                               + make_interval(mins => minutes)
                               + interval '30 minutes' - now()) / 60)::int as minutes_left
      from admin_classes
     where started_at is not null
       and ended_at is null
       and cancelled_at is null
       and started_at > now() - interval '6 hours'
  `) as BoardClass[];

  const now = Math.floor(Date.now() / WINDOW_MS);
  const given = Buffer.from(code);
  for (const c of open) {
    for (const w of [now, now - 1]) {
      const want = Buffer.from(codeFor(c.id, w));
      if (timingSafeEqual(given, want)) return c;
    }
  }
  return null;
}
