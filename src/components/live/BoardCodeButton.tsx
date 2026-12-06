"use client";

import { useState } from "react";
import { Presentation, X } from "lucide-react";

/**
 * "Board" in the teacher's room header: shows the code the classroom's smart
 * board types at kidskolkata.org/board to join this class as a second screen.
 *
 * Fetched on tap, not at render, because a code lives 10 to 20 minutes and a
 * teacher may open this an hour into the lesson.
 */
export default function BoardCodeButton({
  getCode,
}: {
  getCode: () => Promise<{ code?: string; message?: string }>;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ code?: string; message?: string } | null>(null);

  async function show() {
    setOpen(true);
    setBusy(true);
    try {
      setSaid(await getCode());
    } catch {
      setSaid({ message: "The code could not be fetched. Check the connection and try again." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={show}
        className="flex shrink-0 items-center gap-1.5 rounded border border-[#E8DCC6] px-2.5 py-1 text-xs font-semibold text-[#7B1E2B]"
      >
        <Presentation className="h-3.5 w-3.5" aria-hidden />
        Board
      </button>
      {open ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-[14px] bg-white p-5 text-[#2B1A1C]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-bold">Show the smart board in this class</h2>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close">
                <X className="h-4 w-4" />
              </button>
            </div>
            {busy ? (
              <p className="text-sm">Getting the code…</p>
            ) : said?.code ? (
              <>
                <p className="text-sm">
                  On the board, open <strong>kidskolkata.org/board</strong> and type:
                </p>
                <p className="my-4 text-center font-mono text-4xl font-bold tracking-[0.3em] text-[#7B1E2B]">
                  {said.code}
                </p>
                <ul className="list-disc space-y-1 pl-5 text-xs text-[#4A3A3C]">
                  <li>Keep this phone on its stand: it stays the camera and the microphone.</li>
                  <li>The board joins silent, so there is no echo.</li>
                  <li>The code works for about 10 minutes. Tap Board again for a new one.</li>
                </ul>
              </>
            ) : (
              <p className="text-sm text-[#B22234]">{said?.message}</p>
            )}
          </div>
        </div>
      ) : null}
    </>
  );
}
