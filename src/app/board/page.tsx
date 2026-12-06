import type { Metadata } from "next";
import BoardClient from "./BoardClient";
import { joinBoard } from "./actions";

export const metadata: Metadata = {
  title: "KIDS · Board",
  robots: { index: false, follow: false },
};

/**
 * kidskolkata.org/board - opened on the classroom's smart board.
 *
 * No sign-in: the teacher's phone shows a code, the board types it, and the
 * board becomes a silent second screen of that one class. See
 * src/lib/live/board.ts.
 */
export default function BoardPage() {
  return <BoardClient join={joinBoard} />;
}
