import type { ReactNode } from "react";
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ChevronLeft, LifeBuoy, RotateCcw, Volume2, VolumeX } from "lucide-react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import Film from "./Film";
import Bird, { BIRD_SIZE, type Mood } from "./Bird";
import { LINE, RTL, WORD, say, type Lang } from "./words";
import { color, font } from "@/theme";
import { face } from "./script";

/**
 * One scene of the guided entry, laid out as Claude Design drew it:
 * the film fills the screen; one short line sits in the darker top; the
 * choices are big and in the middle; back, replay, mute and "I'm stuck" are
 * small and in the corners, and nothing else is on screen.
 */
export default function Stage({
  scene,
  lang,
  mood = "rest",
  line,
  sub,
  muted,
  onMute,
  onReplay,
  hasVoice,
  onBack,
  onStuck,
  onFilmEnd,
  children,
}: {
  scene: string;
  lang: Lang;
  mood?: Mood;
  /** Overrides the scene's own line (e.g. "Welcome back, Anushree"). */
  line?: string;
  /** A second, smaller line, used only where something must be read (a name, a number). */
  sub?: string;
  muted: boolean;
  onMute: () => void;
  onReplay: () => void;
  hasVoice: boolean;
  onBack?: () => void;
  onStuck?: () => void;
  onFilmEnd?: () => void;
  children?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const rtl = RTL[lang];
  const text = line ?? (LINE[scene] ? say(LINE[scene], lang) : "");

  return (
    <View style={styles.root}>
      <Film scene={scene} onEnd={onFilmEnd} />
      <LinearGradient colors={["rgba(20,6,8,0.78)", "rgba(20,6,8,0.25)", "rgba(20,6,8,0)"]} style={styles.topShade} pointerEvents="none" />
      <LinearGradient colors={["rgba(20,6,8,0)", "rgba(20,6,8,0.45)", "rgba(20,6,8,0.8)"]} style={styles.bottomShade} pointerEvents="none" />
      <Bird scene={scene} mood={mood} rtl={rtl} />

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={[styles.corners, { paddingTop: insets.top + 6 }]}>
          {onBack ? (
            <Corner onPress={onBack} label="Back">
              <ChevronLeft size={26} color={color.white} />
            </Corner>
          ) : (
            <View style={styles.cornerGap} />
          )}
          <View style={{ flexDirection: "row", gap: 8 }}>
            {hasVoice ? (
              <Corner onPress={onReplay} label="Say it again">
                <RotateCcw size={22} color={color.white} />
              </Corner>
            ) : null}
            <Corner onPress={onMute} label={muted ? "Voice on" : "Voice off"}>
              {muted ? <VolumeX size={22} color={color.white} /> : <Volume2 size={22} color={color.white} />}
            </Corner>
          </View>
        </View>

        <Animated.View key={`${scene}-${text}`} entering={FadeIn.duration(350)} exiting={FadeOut.duration(150)} style={styles.lineWrap}>
          {text ? <Text style={[styles.line, face(text, 30), rtl && styles.rtl]}>{text}</Text> : null}
          {sub ? <Text style={[styles.sub, face(sub, 19, "600"), rtl && styles.rtl]}>{sub}</Text> : null}
        </Animated.View>

        <View style={styles.middle}>{children}</View>

        {/* Tall enough that the perched bird (bottom right) never covers a choice. */}
        <View style={[styles.bottom, { paddingBottom: insets.bottom + 10, minHeight: insets.bottom + BIRD_SIZE + 10 }]}>
          {onStuck ? (
            <Pressable onPress={onStuck} style={styles.stuck} accessibilityRole="button">
              <LifeBuoy size={18} color={color.white} />
              <Text style={[styles.stuckText, face(say(WORD.stuck, lang), 14, "600")]}>{say(WORD.stuck, lang)}</Text>
            </Pressable>
          ) : null}
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

function Corner({ onPress, label, children }: { onPress: () => void; label: string; children: ReactNode }) {
  return (
    <Pressable onPress={onPress} style={styles.corner} accessibilityRole="button" accessibilityLabel={label} hitSlop={8}>
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.maroonDeep },
  topShade: { position: "absolute", left: 0, right: 0, top: 0, height: "42%" },
  bottomShade: { position: "absolute", left: 0, right: 0, bottom: 0, height: "55%" },
  corners: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 12 },
  corner: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: "rgba(0,0,0,0.32)",
    alignItems: "center",
    justifyContent: "center",
  },
  cornerGap: { width: 46, height: 46 },
  lineWrap: { marginTop: 64, paddingHorizontal: 24, minHeight: 96 },
  line: {
    color: color.white,
    fontFamily: font.bodyBold,
    fontSize: 30,
    lineHeight: 42,
    textAlign: "center",
    textShadowColor: "rgba(0,0,0,0.6)",
    textShadowRadius: 8,
  },
  sub: {
    marginTop: 8,
    color: color.goldWash,
    fontFamily: font.bodySemibold,
    fontSize: 19,
    lineHeight: 27,
    textAlign: "center",
    textShadowColor: "rgba(0,0,0,0.6)",
    textShadowRadius: 6,
  },
  rtl: { writingDirection: "rtl" },
  middle: { flex: 1, justifyContent: "center", paddingHorizontal: 22 },
  bottom: { flexDirection: "row", paddingHorizontal: 14, minHeight: 40, alignItems: "flex-end" },
  stuck: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: "rgba(0,0,0,0.35)",
  },
  stuckText: { color: color.white, fontFamily: font.bodySemibold, fontSize: 14 },
});
