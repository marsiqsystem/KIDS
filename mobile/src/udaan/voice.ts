import { useCallback, useEffect, useRef } from "react";
import { voiceClip } from "./media";
import type { Lang } from "./words";

/**
 * The voice that speaks each scene by itself.
 *
 * One clip at a time: a new scene, a replay or mute stops whatever is
 * speaking. Silent where there is no clip yet, where muted, and on builds
 * 14–15, which have no native audio module (expo-audio from build 16; it is
 * required inside a try for the same reason as expo-video in Film.tsx).
 */
type EA = typeof import("expo-audio");
let ea: EA | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  ea = require("expo-audio") as EA;
} catch {
  ea = null;
}

type Player = ReturnType<EA["createAudioPlayer"]>;

export function useVoice(lang: Lang | null, scene: string, muted: boolean) {
  const player = useRef<Player | null>(null);

  const stop = useCallback(() => {
    try {
      player.current?.pause();
      player.current?.remove();
    } catch {
      // Already gone.
    }
    player.current = null;
  }, []);

  const speak = useCallback(() => {
    stop();
    if (!ea || !lang || muted) return;
    // The language screen says "tap here" in each language, one after another;
    // every other scene speaks once, in the chosen language.
    const queue = (scene === "lang" ? (["bn", "hi", "ur", "en"] as Lang[]) : [lang])
      .map((l) => voiceClip(l, scene))
      .filter((c): c is number => c != null);
    const next = () => {
      const clip = queue.shift();
      if (clip == null) return;
      try {
        const p = ea!.createAudioPlayer(clip);
        player.current = p;
        p.addListener("playbackStatusUpdate", (st) => {
          if (st.didJustFinish && player.current === p) {
            p.remove();
            player.current = null;
            setTimeout(next, 250);
          }
        });
        p.play();
      } catch {
        player.current = null;
      }
    };
    next();
  }, [lang, scene, muted, stop]);

  useEffect(() => {
    // A short breath after the scene arrives, so the voice does not talk over
    // the bird's landing.
    const t = setTimeout(speak, 450);
    return () => {
      clearTimeout(t);
      stop();
    };
  }, [speak, stop]);

  return { replay: speak, stop, hasVoice: Boolean(ea && lang && voiceClip(lang, scene)) };
}
