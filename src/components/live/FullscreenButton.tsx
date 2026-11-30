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
 */
export default function FullscreenButton() {
  const [full, setFull] = useState(false);

  useEffect(() => {
    const sync = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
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

  return (
    <button
      type="button"
      onClick={toggle}
      className="ml-auto flex shrink-0 items-center gap-1.5 rounded border border-[#E8DCC6] px-2.5 py-1 text-xs font-semibold text-[#7B1E2B]"
    >
      {full ? <Minimize2 className="h-3.5 w-3.5" aria-hidden /> : <Maximize2 className="h-3.5 w-3.5" aria-hidden />}
      {full ? "Exit full screen" : "Full screen"}
    </button>
  );
}
