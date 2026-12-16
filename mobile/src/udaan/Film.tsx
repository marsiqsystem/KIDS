import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import { FILM, POSTER, filmUrl } from "./media";

/**
 * The full-screen picture behind a scene.
 *
 * The poster (shipped in the app) shows at once and drifts slowly, so the
 * screen is alive from the first frame. Where the phone has a video player
 * (expo-video, from build 16) the film streams over it and fades in when it
 * can play; until then, and on builds 14–15, the drifting poster IS the film.
 *
 * ⚠️ expo-video is required inside a try, as expo-screen-orientation is
 * (src/lib/orientation.ts): builds 14–15 take the same over-the-air updates
 * but have no native video module, and importing it there throws.
 */
type EV = typeof import("expo-video");
let ev: EV | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  ev = require("expo-video") as EV;
} catch {
  ev = null;
}

export default function Film({ scene, onEnd }: { scene: string; onEnd?: () => void }) {
  const f = FILM[scene] ?? FILM.lang;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Drift poster={POSTER[f.file]} />
      {ev ? <Video key={f.file} file={f.file} loop={f.loop} onEnd={onEnd} /> : <EndAfter ms={f.loop ? 0 : 6000} onEnd={onEnd} />}
    </View>
  );
}

function Drift({ poster }: { poster: number | undefined }) {
  const s = useSharedValue(1);
  useEffect(() => {
    s.set(1);
    s.set(withRepeat(withTiming(1.08, { duration: 9000, easing: Easing.inOut(Easing.quad) }), -1, true));
  }, [poster, s]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: s.get() }] }));
  return (
    <Animated.View style={[StyleSheet.absoluteFill, style]}>
      <Image source={poster} style={StyleSheet.absoluteFill} contentFit="cover" transition={250} />
    </Animated.View>
  );
}

/** Without a player, a "plays once" film still ends, so the scene moves on. */
function EndAfter({ ms, onEnd }: { ms: number; onEnd?: () => void }) {
  useEffect(() => {
    if (!ms || !onEnd) return;
    const t = setTimeout(onEnd, ms);
    return () => clearTimeout(t);
  }, [ms, onEnd]);
  return null;
}

function Video({ file, loop, onEnd }: { file: string; loop: boolean; onEnd?: () => void }) {
  const V = ev!;
  const [ready, setReady] = useState(false);
  const player = V.useVideoPlayer({ uri: filmUrl(file), useCaching: true }, (p) => {
    p.loop = loop;
    p.muted = true;
    p.play();
  });

  useEffect(() => {
    const a = player.addListener("statusChange", ({ status }) => {
      if (status === "readyToPlay") setReady(true);
      // No signal or a missing file: the poster stays, and a "once" film must
      // still end so the child is not left waiting on a picture.
      if (status === "error" && !loop) onEnd?.();
    });
    const b = player.addListener("playToEnd", () => {
      if (!loop) onEnd?.();
    });
    return () => {
      a.remove();
      b.remove();
    };
  }, [player, loop, onEnd]);

  const o = useSharedValue(0);
  useEffect(() => {
    o.set(withTiming(ready ? 1 : 0, { duration: 500 }));
  }, [ready, o]);
  const style = useAnimatedStyle(() => ({ opacity: o.get() }));

  return (
    <Animated.View style={[StyleSheet.absoluteFill, style]}>
      <V.VideoView player={player} style={StyleSheet.absoluteFill} contentFit="cover" nativeControls={false} />
    </Animated.View>
  );
}
