import type { ReactNode } from "react";
import { Text as RNText, StyleSheet, type TextProps } from "react-native";

import { font } from "@/theme";
import { face } from "@/udaan/script";

/**
 * React Native's Text, except that a heading set in the display face switches
 * to the right Noto font when its words are Bengali, Hindi or Urdu.
 *
 * Playfair has no Indic or Urdu letters. Android borrows them from the phone's
 * own fonts but measures the line with Playfair's, and clips what does not fit:
 * "फिर से स्वागत" drew as "फिर से" on the sign-in screen (emulator, 16 Dec 2026).
 * Inter, the body face, borrows them without that fault, so body text is left
 * alone.
 */
export function Text(props: TextProps) {
  const flat = StyleSheet.flatten(props.style);
  if (flat?.fontFamily !== font.display) return <RNText {...props} />;
  const swap = face(words(props.children), flat.fontSize ?? 16, "700");
  return swap ? <RNText {...props} style={[props.style, swap]} /> : <RNText {...props} />;
}

/** The plain words of a Text, not those of any Text nested inside it. */
function words(children: ReactNode): string {
  if (typeof children === "string" || typeof children === "number") return String(children);
  if (Array.isArray(children)) return children.map(words).join("");
  return "";
}
