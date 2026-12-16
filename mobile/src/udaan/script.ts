import type { TextStyle } from "react-native";

/**
 * The type for a piece of text, by the script it is written in.
 *
 * Inter (the app's font) has no Bengali, Devanagari or Urdu letters. The phone
 * borrowed them from its own fonts, whose tall line boxes left the words
 * sitting low and off-centre in their buttons (Umar's phone, 11 Dec 2026;
 * the phone's sans-serif did the same on the emulator). So each script has
 * its own Noto font, shipped with the app and loaded in the root layout,
 * drawn to sit in the middle of its line.
 */
const BENGALI = /[ঀ-৿]/;
const DEVANAGARI = /[ऀ-ॿ]/;
const ARABIC = /[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]/;

type Weight = "600" | "700";
const FONT: Record<"bn" | "hi" | "ur", Record<Weight, string>> = {
  bn: { "600": "NotoSansBengali_600SemiBold", "700": "NotoSansBengali_700Bold" },
  hi: { "600": "NotoSansDevanagari_600SemiBold", "700": "NotoSansDevanagari_700Bold" },
  ur: { "600": "NotoNaskhArabic_600SemiBold", "700": "NotoNaskhArabic_700Bold" },
};

export function face(text: string | null | undefined, size: number, weight: TextStyle["fontWeight"] = "700"): TextStyle | null {
  if (!text) return null;
  const script = BENGALI.test(text) ? "bn" : DEVANAGARI.test(text) ? "hi" : ARABIC.test(text) ? "ur" : null;
  if (!script) return null;
  const w: Weight = weight === "700" || weight === "bold" ? "700" : "600";
  // No lineHeight: on Android React Native puts all of a taller line's extra
  // space ABOVE the words, which is what pushed them down. The size argument
  // stays for when a script needs its own size.
  void size;
  return { fontFamily: FONT[script][w], includeFontPadding: false };
}
