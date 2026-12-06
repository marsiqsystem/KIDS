"use server";

import { classForBoardCode } from "@/lib/live/board";
import { liveConfigured, liveDomain, mintToken } from "@/lib/live/jitsi";
import { logAdminEvent } from "@/lib/admin/staff";

export type BoardJoin =
  | { ok: true; domain: string; room: string; jwt: string; title: string }
  | { ok: false; message: string };

/**
 * A board turns a code from the teacher's phone into a seat in that class.
 *
 * The board is a moderator, because Jitsi lets only moderators share a screen
 * here (screen sharing is a signed token feature, src/lib/live/jitsi.ts) and
 * the class runs in moderated mode. It joins silent, camera and microphone off
 * (BoardRoom); the teacher's phone stays the camera and the microphone.
 */
export async function joinBoard(typed: string): Promise<BoardJoin> {
  if (!liveConfigured()) return { ok: false, message: "The class server is not set up." };

  const c = await classForBoardCode(typed);
  if (!c) {
    return {
      ok: false,
      message: "That code does not match an open class. Tap Board on the teacher's phone for a fresh one.",
    };
  }

  const jwt = mintToken(c.room, { id: `board-${c.id}`, name: "Board", moderator: true });
  await logAdminEvent("board", "board_joined", undefined, { class_id: c.id });

  return { ok: true, domain: liveDomain(), room: c.room, jwt, title: c.title };
}
