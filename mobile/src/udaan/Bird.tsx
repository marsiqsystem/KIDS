import { useEffect, useRef, useState } from "react";
import { StyleSheet, useWindowDimensions } from "react-native";
import { Image } from "expo-image";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { BIRD, type Pose } from "./media";

/**
 * The kingfisher that carries the child from scene to scene.
 *
 * Five still poses (Umar's images, 10 Dec 2026). It FLIES IN at every new
 * scene (wings up and down swapped every 130 ms — the flap) and perches in
 * the free bottom-right corner, beside "I'm stuck" — never over the corner
 * buttons, the question or the choices (12 Dec: in the top corner it sat on
 * the buttons and read as a pasted picture). Perched, it stays alive: every
 * few seconds it hops, flutters or tilts its head. Waiting (an error) it
 * keeps its head tilted; happy (a success) it hops for joy. While the app is
 * looking something up it circles over the middle of the screen.
 *
 * Positions are offsets from the perch, which is anchored to the bottom
 * right; Stage keeps that corner clear (styles.bottom minHeight).
 */
export type Mood = "rest" | "wait" | "happy" | "circle";

export const BIRD_SIZE = 84;
const SIZE = BIRD_SIZE;

type Idle = "none" | "tilt" | "flutter";

export default function Bird({ scene, mood, rtl }: { scene: string; mood: Mood; rtl: boolean }) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // Off-screen on the side the reader starts from, and a little up.
  const startX = rtl ? SIZE + 30 : -width;
  const startY = -height * 0.35;
  const x = useSharedValue(startX);
  const y = useSharedValue(startY);
  const hop = useSharedValue(0);
  // The scene the bird has finished landing on; until then it is flying.
  const [landedOn, setLandedOn] = useState<string | null>(null);
  const [idle, setIdle] = useState<Idle>("none");
  const flying = mood === "circle" || landedOn !== scene || idle === "flutter";
  const [wingUp, setWingUp] = useState(true);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  // Every new scene: fly in, then perch — or, while the server is asked,
  // keep circling over the middle.
  useEffect(() => {
    cancelAnimation(x);
    cancelAnimation(y);
    if (mood === "circle") {
      x.set(
        withRepeat(
          withSequence(
            withTiming(-width * 0.68, { duration: 1400, easing: Easing.inOut(Easing.sin) }),
            withTiming(-width * 0.08, { duration: 1400, easing: Easing.inOut(Easing.sin) }),
          ),
          -1,
          true,
        ),
      );
      y.set(-height * 0.42);
      y.set(withRepeat(withTiming(-height * 0.5, { duration: 700, easing: Easing.inOut(Easing.sin) }), -1, true));
      return;
    }
    const ms = 1000;
    x.set(startX);
    y.set(startY);
    x.set(withTiming(0, { duration: ms, easing: Easing.out(Easing.cubic) }));
    // A swoop: dips below the line of flight, then settles on the perch.
    y.set(
      withSequence(
        withTiming(-height * 0.08, { duration: ms * 0.7, easing: Easing.inOut(Easing.quad) }),
        withTiming(0, { duration: ms * 0.3, easing: Easing.out(Easing.quad) }),
      ),
    );
    const t = setTimeout(() => setLandedOn(scene), ms);
    return () => clearTimeout(t);
  }, [scene, mood, x, y, width, height, startX, startY]);

  // Alive on the perch: something small every 3–5 s.
  useEffect(() => {
    if (landedOn !== scene || mood === "circle") return;
    let stop = false;
    const later = (ms: number, fn: () => void) => {
      const t = setTimeout(() => !stop && fn(), ms);
      timers.current.push(t);
    };
    const hopOnce = (h: number, ms: number) =>
      withSequence(
        withTiming(-h, { duration: ms, easing: Easing.out(Easing.quad) }),
        withTiming(0, { duration: ms, easing: Easing.in(Easing.quad) }),
      );
    const act = () => {
      if (mood === "happy") {
        // Hops for joy, wings going.
        setIdle("flutter");
        hop.set(withSequence(hopOnce(26, 200), hopOnce(18, 180), hopOnce(10, 160)));
        later(1100, () => setIdle("none"));
      } else if (mood === "wait") {
        // Already tilted: a small shuffle.
        hop.set(hopOnce(6, 150));
      } else {
        const r = Math.random();
        if (r < 0.4) {
          hop.set(withSequence(hopOnce(14, 170), hopOnce(7, 140)));
        } else if (r < 0.7) {
          setIdle("flutter");
          hop.set(withSequence(withTiming(-22, { duration: 260 }), withTiming(-22, { duration: 240 }), withTiming(0, { duration: 260, easing: Easing.in(Easing.quad) })));
          later(760, () => setIdle("none"));
        } else {
          setIdle("tilt");
          later(1100, () => setIdle("none"));
        }
      }
      later(3000 + Math.random() * 2000, act);
    };
    later(mood === "happy" ? 200 : 1600, act);
    return () => {
      stop = true;
      timers.current.forEach(clearTimeout);
      timers.current = [];
      cancelAnimation(hop);
      hop.set(0);
      setIdle("none");
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [landedOn, scene, mood]);

  // The flap.
  useEffect(() => {
    if (!flying) return;
    const t = setInterval(() => setWingUp((w) => !w), 130);
    return () => clearInterval(t);
  }, [flying]);

  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: x.get() }, { translateY: y.get() + hop.get() }],
  }));

  const pose: Pose = flying
    ? wingUp
      ? "flyUp"
      : "flyDown"
    : mood === "wait" || idle === "tilt"
      ? "wait"
      : mood === "happy"
        ? "happy"
        : "perched";

  // The flying poses face right; flying in from the right (Urdu) they must
  // face left. While circling it turns with the direction of travel only
  // roughly, so keep the reader's direction.
  const flip = rtl && flying && landedOn !== scene;

  return (
    <Animated.View style={[styles.bird, { bottom: insets.bottom + 4 }, style]} pointerEvents="none">
      <Image source={BIRD[pose]} style={[styles.img, flip ? styles.flip : null]} contentFit="contain" cachePolicy="memory" />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bird: { position: "absolute", right: 10, width: SIZE, height: SIZE, zIndex: 5 },
  img: { width: SIZE, height: SIZE },
  flip: { transform: [{ scaleX: -1 }] },
});
