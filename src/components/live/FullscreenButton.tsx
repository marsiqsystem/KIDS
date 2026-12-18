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
 *
 * 18 Dec 2026: every recording from 16–18 Dec (four teachers) was still on its
 * side, and so was the live picture students saw. Teachers could press "Not
 * now", and a full screen that stays upright (the lock refused, auto-rotate
 * off) also hid the bar. So for a teacher on a phone, the bar now has no way
 * to skip it. It stays until the screen itself is sideways, and if full screen
 * is on but the screen is still upright, it says to turn auto-rotate on.
 * Admins keep "Not now", so the office can look in from a phone held upright.
 */
export default function FullscreenButton({ skippable = false }: { skippable?: boolean }) {
  const [full, setFull] = useState(false);
  const [phone, setPhone] = useState(false);
  const [sideways, setSideways] = useState(false);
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
    // What the camera follows: the screen's own way round, not the hand's.
    const land = window.matchMedia("(orientation: landscape)");
    const syncSideways = () => setSideways(land.matches);
    syncSideways();
    land.addEventListener("change", syncSideways);
    return () => {
      document.removeEventListener("fullscreenchange", sync);
      mq.removeEventListener("change", syncPhone);
      land.removeEventListener("change", syncSideways);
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

  // Sideways is the only way out for a teacher. Admins may also wave it away.
  const nag = phone && !sideways && !(skippable && later);
  // Full screen is on, yet the screen stayed upright: the lock was refused.
  const stuck = full && !sideways;

  return (
    <>
    {nag ? (
      <div className="fixed inset-x-0 top-0 z-[60] flex flex-col items-center gap-2 bg-[#7B1E2B] px-4 py-4 text-center text-white shadow-lg">
        {stuck ? (
          <p className="w-full max-w-md rounded-lg bg-white px-4 py-3 text-base font-bold text-[#7B1E2B]">
            📱 Turn auto-rotate on, then hold the phone sideways
          </p>
        ) : (
          <button
            type="button"
            onClick={toggle}
            className="w-full max-w-md rounded-lg bg-white px-4 py-3 text-base font-bold text-[#7B1E2B]"
          >
            📱 Tap here, then hold the phone sideways
          </button>
        )}
        <p className="text-xs leading-snug">
          Your phone is upright, so students and the recording see the board on its side. Swipe
          down from the top of the screen, switch on Auto-rotate, and turn the phone sideways.
          This bar goes away by itself once the screen is sideways.
        </p>
        {skippable ? (
          <button type="button" onClick={() => setLater(true)} className="text-xs underline">
            Not now
          </button>
        ) : null}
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
