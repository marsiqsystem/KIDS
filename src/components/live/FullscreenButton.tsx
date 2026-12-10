"use client";

import { useEffect, useState } from "react";
import { Maximize2, Minimize2 } from "lucide-react";

/**
 * Full screen, and on a phone, sideways.
 *
 * A teacher on a phone held upright sends a tall picture, which every laptop
 * and the recording show as a narrow strip between grey bars (seen in the
 * office test, 30 Nov 2026). A web page may only lock the orientation once it
 * is full screen, so this does both in one tap. Android Chrome honours the
 * lock; iPhone Safari does not, and there the teacher turns the phone by hand.
 *
 * 10 Dec 2026: a teacher held the phone sideways with auto-rotate OFF, never
 * pressed the small button, and the whole English recording came out on its
 * side (the phone still thought it was upright, so the camera sent a tall,
 * turned picture). So on a phone a big bar now covers the top of the room
 * until it is tapped, and comes back whenever full screen is left.
 */
export default function FullscreenButton() {
  const [full, setFull] = useState(false);
  const [phone, setPhone] = useState(false);
  const [later, setLater] = useState(false);

  useEffect(() => {
    const sync = () => {
      const on = Boolean(document.fullscreenElement);
      setFull(on);
      if (!on) setLater(false);
    };
    document.addEventListener("fullscreenchange", sync);
    // A touch screen that is small in at least one direction: a phone, not a
    // smart board (touch, but large) and not a laptop.
    const mq = window.matchMedia("(pointer: coarse) and (max-width: 900px), (pointer: coarse) and (max-height: 600px)");
    const syncPhone = () => setPhone(mq.matches);
    syncPhone();
    mq.addEventListener("change", syncPhone);
    return () => {
      document.removeEventListener("fullscreenchange", sync);
      mq.removeEventListener("change", syncPhone);
    };
  }, []);

  async function toggle() {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        return;
      }
      await document.documentElement.requestFullscreen();
      // Not in TypeScript's lib for every target; absent on iPhone.
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (o: "landscape") => Promise<void>;
      };
      await orientation.lock?.("landscape").catch(() => {});
    } catch {
      // Full screen refused (iPhone, or an old browser). Nothing to undo.
    }
  }

  const nag = phone && !full && !later;

  return (
    <>
    {nag ? (
      <div className="fixed inset-x-0 top-0 z-[60] flex flex-col items-center gap-2 bg-[#7B1E2B] px-4 py-4 text-center text-white shadow-lg">
        <button
          type="button"
          onClick={toggle}
          className="w-full max-w-md rounded-lg bg-white px-4 py-3 text-base font-bold text-[#7B1E2B]"
        >
          📱 Tap here, then hold the phone sideways
        </button>
        <p className="text-xs leading-snug">
          Otherwise students and the recording see the class on its side. On an iPhone, turn
          auto-rotate on and hold the phone sideways.
        </p>
        <button type="button" onClick={() => setLater(true)} className="text-xs underline">
          Not now
        </button>
      </div>
    ) : null}
    <button
      type="button"
      onClick={toggle}
      className="ml-auto flex shrink-0 items-center gap-1.5 rounded border border-[#E8DCC6] px-2.5 py-1 text-xs font-semibold text-[#7B1E2B]"
    >
      {full ? <Minimize2 className="h-3.5 w-3.5" aria-hidden /> : <Maximize2 className="h-3.5 w-3.5" aria-hidden />}
      {full ? "Exit full screen" : "Full screen"}
    </button>
    </>
  );
}
