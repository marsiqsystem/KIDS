import { useEffect, useState } from "react";
import { StyleSheet, useWindowDimensions } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";

/**
 * The opening screen: the app icon spread across the whole page — its night
 * sky running down into the green — with the figure reaching for the stars.
 *
 * Android's own splash can only be one flat colour with a small picture, so
 * that is the icon's darkest colour with the figure (app.json); this takes
 * over the moment the app's code starts, stays at least MIN_MS, and fades out
 * once the app below is ready. The colours are read off icon-full-1024.png.
 */
const SKY = ["#0a1512", "#0a1612", "#0e1f19", "#0a4033", "#017260", "#009d8c", "#32bead", "#63c8bc"] as const;
const AT = [0, 0.2, 0.34, 0.44, 0.54, 0.64, 0.78, 1] as const;
const MIN_MS = 1400;

export default function Launch({ ready }: { ready: boolean }) {
  const { width } = useWindowDimensions();
  const [held, setHeld] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setHeld(false), MIN_MS);
    return () => clearTimeout(t);
  }, []);

  if (ready && !held) return null;
  const size = Math.min(width * 0.78, 420);
  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.root]} entering={FadeIn.duration(200)} exiting={FadeOut.duration(400)} pointerEvents="none">
      <LinearGradient colors={SKY} locations={AT} style={StyleSheet.absoluteFill} />
      <Image source={require("../../assets/images/splash-figure.png")} style={{ width: size, height: size }} contentFit="contain" />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { alignItems: "center", justifyContent: "center", zIndex: 100, elevation: 100 },
});
