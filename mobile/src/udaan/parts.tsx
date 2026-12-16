import { useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from "expo-camera";
import { Delete, Eye, EyeOff } from "lucide-react-native";
import { uidFromCard } from "@/components/CardScan";
import { findSchools } from "@/lib/school-search";
import { MONTHS, WORD, LANG_NAME, LANGS, say, type Lang } from "./words";
import { color, font } from "@/theme";
import { face } from "./script";

/**
 * The pieces a scene is made of. Everything big enough for a thumb, with as
 * few words as the scene can manage; numbers stay in Western digits, which is
 * how they are printed on the card and checked by the server.
 */

type Icon = ComponentType<{ size?: number; color?: string }>;

export type Choice = { key: string; label: string; icon?: Icon; tone?: "main" | "soft" };

/** Two or three big buttons in the middle of the screen. */
export function Choices({ items, onPick, busy }: { items: Choice[]; onPick: (key: string) => void; busy?: boolean }) {
  return (
    <View style={{ gap: 14 }}>
      {items.map((c) => {
        const I = c.icon;
        const soft = c.tone === "soft";
        return (
          <Pressable
            key={c.key}
            disabled={busy}
            onPress={() => onPick(c.key)}
            style={({ pressed }) => [styles.choice, soft && styles.choiceSoft, pressed && styles.pressed, busy && { opacity: 0.6 }]}
            accessibilityRole="button"
          >
            {I ? <I size={28} color={soft ? color.white : color.maroon} /> : null}
            <Text style={[styles.choiceText, face(c.label, 22), soft && { color: color.white }]}>{c.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** The four languages, each written in itself. */
export function LangGrid({ onPick }: { onPick: (l: Lang) => void }) {
  return (
    <View style={styles.grid}>
      {LANGS.map((l) => (
        <Pressable key={l} onPress={() => onPick(l)} style={({ pressed }) => [styles.langTile, pressed && styles.pressed]} accessibilityRole="button">
          <Text style={[styles.langText, face(LANG_NAME[l], 28)]}>{LANG_NAME[l]}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** Boxes that fill as digits are tapped on a big keypad. */
export function DigitPad({
  length,
  groups,
  value,
  onChange,
  onDone,
  doneLabel,
  busy,
}: {
  length: number;
  groups: number[];
  value: string;
  onChange: (v: string) => void;
  onDone: () => void;
  doneLabel: string;
  busy?: boolean;
}) {
  const press = (k: string) => {
    if (k === "del") onChange(value.slice(0, -1));
    else if (value.length < length) onChange(value + k);
  };
  const starts = groups.map((_, gi) => groups.slice(0, gi).reduce((a, b) => a + b, 0));
  return (
    <View style={{ gap: 14 }}>
      <View style={styles.boxes}>
        {groups.map((g, gi) => {
          const from = starts[gi];
          return (
            <View key={gi} style={styles.boxGroup}>
              {Array.from({ length: g }, (_, i) => (
                <View key={i} style={[styles.box, value[from + i] ? styles.boxFull : null]}>
                  <Text style={styles.boxText}>{value[from + i] ?? ""}</Text>
                </View>
              ))}
            </View>
          );
        })}
      </View>
      <View style={styles.pad}>
        {["1", "2", "3", "4", "5", "6", "7", "8", "9", "del", "0", "ok"].map((k) =>
          k === "ok" ? (
            <Pressable
              key={k}
              disabled={value.length !== length || busy}
              onPress={onDone}
              style={({ pressed }) => [styles.key, styles.keyOk, (value.length !== length || busy) && { opacity: 0.4 }, pressed && styles.pressed]}
              accessibilityRole="button"
            >
              {busy ? <ActivityIndicator color={color.white} /> : <Text style={[styles.keyText, { color: color.white, fontSize: 17 }, face(doneLabel, 17)]}>{doneLabel}</Text>}
            </Pressable>
          ) : (
            <Pressable key={k} onPress={() => press(k)} style={({ pressed }) => [styles.key, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel={k === "del" ? "Delete" : k}>
              {k === "del" ? <Delete size={26} color={color.maroon} /> : <Text style={styles.keyText}>{k}</Text>}
            </Pressable>
          ),
        )}
      </View>
    </View>
  );
}

/** One big text box and a Next button under it. */
export function NameBox({
  value,
  onChange,
  onDone,
  placeholder,
  doneLabel,
  hint,
  min = 2,
}: {
  value: string;
  onChange: (v: string) => void;
  onDone: () => void;
  placeholder: string;
  doneLabel: string;
  /** Shown when typed letters were not A–Z. */
  hint?: string;
  min?: number;
}) {
  const ok = value.trim().length >= min;
  // Only A–Z reaches the register's spelling. A Bengali or Hindi keyboard's
  // letters were dropped without a word, and the box just stayed empty.
  const [dropped, setDropped] = useState(false);
  return (
    <View style={{ gap: 14 }}>
      {dropped && hint ? <Text style={[styles.hint, face(hint, 16, "600")]}>{hint}</Text> : null}
      <TextInput
        value={value}
        onChangeText={(t) => {
          const kept = t.replace(/[^A-Za-z .'-]/g, "");
          setDropped(kept !== t);
          onChange(kept);
        }}
        placeholder={placeholder}
        placeholderTextColor={color.inkFaint}
        autoCapitalize="characters"
        autoCorrect={false}
        autoFocus
        returnKeyType="next"
        onSubmitEditing={() => ok && onDone()}
        style={styles.input}
      />
      <Big label={doneLabel} onPress={onDone} disabled={!ok} />
    </View>
  );
}

export function Big({ label, onPress, disabled, busy }: { label: string; onPress: () => void; disabled?: boolean; busy?: boolean }) {
  return (
    <Pressable
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [styles.big, (disabled || busy) && { opacity: 0.45 }, pressed && styles.pressed]}
      accessibilityRole="button"
    >
      {busy ? <ActivityIndicator color={color.white} /> : <Text style={[styles.bigText, face(label, 21)]}>{label}</Text>}
    </Pressable>
  );
}

/** Year, then month, then day, each a grid of chips; the three pills on top say what is chosen. */
export function DobPicker({ lang, onDone }: { lang: Lang; onDone: (d: { day: string; month: string; year: string }) => void }) {
  const [y, setY] = useState<number | null>(null);
  const [m, setM] = useState<number | null>(null);
  const stage = y == null ? "year" : m == null ? "month" : "day";
  const years = useMemo(() => Array.from({ length: 15 }, (_, i) => 2003 + i), []);
  const days = y != null && m != null ? new Date(y, m + 1, 0).getDate() : 31;

  return (
    <View style={{ gap: 12 }}>
      <View style={styles.pills}>
        <Pill label={y ? String(y) : say(WORD.year, lang)} on={stage === "year"} onPress={() => (setY(null), setM(null))} />
        <Pill label={m != null ? MONTHS[lang][m] : say(WORD.month, lang)} on={stage === "month"} onPress={() => y && setM(null)} />
        <Pill label={say(WORD.day, lang)} on={stage === "day"} onPress={() => {}} />
      </View>
      <View style={styles.chips}>
        {stage === "year"
          ? years.map((v) => <Chip key={v} label={String(v)} onPress={() => setY(v)} wide />)
          : stage === "month"
            ? MONTHS[lang].map((v, i) => <Chip key={v} label={v} onPress={() => setM(i)} wide />)
            : Array.from({ length: days }, (_, i) => i + 1).map((d) => (
                <Chip key={d} label={String(d)} onPress={() => onDone({ day: String(d), month: String((m ?? 0) + 1), year: String(y) })} />
              ))}
      </View>
    </View>
  );
}

function Pill({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.pill, on && styles.pillOn]} accessibilityRole="button">
      <Text style={[styles.pillText, face(label, 16, "600"), on && { color: color.maroon }]}>{label}</Text>
    </Pressable>
  );
}

function Chip({ label, onPress, wide }: { label: string; onPress: () => void; wide?: boolean }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.chip, wide ? styles.chipWide : null, pressed && styles.pressed]} accessibilityRole="button">
      <Text style={[styles.chipText, face(label, 17)]}>{label}</Text>
    </Pressable>
  );
}

export type School = { centre_code: string; school_code: string; school_name: string; centre_name: string };

/** A few letters, then tap the school. "Not here" when it is missing. */
export function SchoolPicker({
  lang,
  schools,
  failed,
  onRetry,
  onPick,
  onMissing,
}: {
  lang: Lang;
  schools: School[] | null;
  /** The list could not be fetched: show Try again, not an empty list. */
  failed?: boolean;
  onRetry?: () => void;
  onPick: (s: School) => void;
  onMissing: () => void;
}) {
  const [q, setQ] = useState("");
  const shown = useMemo(() => (q.trim().length >= 2 && schools ? findSchools(schools, q).slice(0, 30) : []), [q, schools]);
  return (
    <View style={{ gap: 10, flex: 1, maxHeight: 420 }}>
      <TextInput
        value={q}
        onChangeText={setQ}
        placeholder={say(WORD.typeSchool, lang)}
        placeholderTextColor={color.inkFaint}
        autoCorrect={false}
        autoFocus
        style={styles.input}
      />
      {schools == null && failed && onRetry ? (
        <Pressable onPress={onRetry} style={styles.missing} accessibilityRole="button">
          <Text style={[styles.missingText, face(say(WORD.retry, lang), 16, "600")]}>{say(WORD.retry, lang)}</Text>
        </Pressable>
      ) : schools == null ? (
        <ActivityIndicator color={color.white} />
      ) : null}
      <FlatList
        data={shown}
        keyboardShouldPersistTaps="handled"
        keyExtractor={(s) => `${s.centre_code}|${s.school_code}`}
        renderItem={({ item }) => (
          <Pressable onPress={() => onPick(item)} style={({ pressed }) => [styles.school, pressed && styles.pressed]} accessibilityRole="button">
            <Text style={styles.schoolName}>{item.school_name}</Text>
            <Text style={styles.schoolCentre}>{item.centre_name}</Text>
          </Pressable>
        )}
        ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
      />
      <Pressable onPress={onMissing} style={styles.missing} accessibilityRole="button">
        <Text style={[styles.missingText, face(say(WORD.notlisted, lang), 16, "600")]}>{say(WORD.notlisted, lang)}</Text>
      </Pressable>
    </View>
  );
}

export const CLASSES = ["IX", "X", "XI", "XII"] as const;
export const STREAMS = ["Arts", "Commerce", "Science"] as const;

/** IX, X, XI, XII as four big tiles; XI and XII then ask the stream. */
export function ClassPicker({ onDone }: { onDone: (cls: string, stream: string) => void }) {
  const [cls, setCls] = useState<string | null>(null);
  const senior = cls === "XI" || cls === "XII";
  return (
    <View style={{ gap: 14 }}>
      <View style={styles.grid}>
        {CLASSES.map((c) => (
          <Pressable
            key={c}
            onPress={() => (c === "XI" || c === "XII" ? setCls(c) : onDone(c, ""))}
            style={({ pressed }) => [styles.langTile, cls === c && styles.tileOn, pressed && styles.pressed]}
            accessibilityRole="button"
          >
            <Text style={[styles.langText, { fontSize: 34 }]}>{c}</Text>
          </Pressable>
        ))}
      </View>
      {senior ? (
        <View style={styles.pills}>
          {STREAMS.map((s) => (
            <Pressable key={s} onPress={() => onDone(cls!, s)} style={({ pressed }) => [styles.pill, styles.pillOn, pressed && styles.pressed]} accessibilityRole="button">
              <Text style={[styles.pillText, { color: color.maroon }]}>{s}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** Make a password: six or more, typed twice, never the User ID. */
export function PasswordPair({
  lang,
  uid,
  onDone,
  busy,
}: {
  lang: Lang;
  uid: string;
  onDone: (pw: string) => void;
  busy?: boolean;
}) {
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [show, setShow] = useState(false);
  const long = a.length >= 6;
  const same = long && a === b;
  const notUid = a.replace(/\s/g, "") !== uid;
  return (
    <View style={{ gap: 12 }}>
      <Secret value={a} onChange={setA} placeholder={say(WORD.password1, lang)} show={show} onToggle={() => setShow((s) => !s)} good={long && notUid} autoFocus />
      <Secret value={b} onChange={setB} placeholder={say(WORD.password2, lang)} show={show} good={same && notUid} />
      <Big label={say(WORD.done, lang)} onPress={() => onDone(a)} disabled={!same || !notUid} busy={busy} />
    </View>
  );
}

/** Sign in: one password box, Go in, and Forgot it. */
export function PasswordOne({
  lang,
  onDone,
  onForgot,
  busy,
}: {
  lang: Lang;
  onDone: (pw: string) => void;
  onForgot: () => void;
  busy?: boolean;
}) {
  const [a, setA] = useState("");
  const [show, setShow] = useState(false);
  return (
    <View style={{ gap: 12 }}>
      <Secret value={a} onChange={setA} placeholder={say(WORD.yourPassword, lang)} show={show} onToggle={() => setShow((s) => !s)} autoFocus />
      <Big label={say(WORD.enter, lang)} onPress={() => onDone(a)} disabled={!a} busy={busy} />
      <Pressable onPress={onForgot} style={styles.missing} accessibilityRole="button">
        <Text style={[styles.missingText, face(say(WORD.forgot, lang), 16, "600")]}>{say(WORD.forgot, lang)}</Text>
      </Pressable>
    </View>
  );
}

function Secret({
  value,
  onChange,
  placeholder,
  show,
  onToggle,
  good,
  autoFocus,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  show: boolean;
  onToggle?: () => void;
  good?: boolean;
  autoFocus?: boolean;
}) {
  return (
    <View>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={color.inkFaint}
        secureTextEntry={!show}
        autoCapitalize="none"
        autoCorrect={false}
        autoFocus={autoFocus}
        style={[styles.input, { writingDirection: "ltr", paddingRight: 54 }, good ? { borderColor: color.teal } : null]}
      />
      {onToggle ? (
        <Pressable onPress={onToggle} style={styles.eye} hitSlop={10} accessibilityLabel={show ? "Hide" : "Show"}>
          {show ? <EyeOff size={22} color={color.inkMuted} /> : <Eye size={22} color={color.inkMuted} />}
        </Pressable>
      ) : null}
    </View>
  );
}

/** The live camera, reading the QR on the KIDS card by itself. */
export function Scanner({ onUid, onDenied, onWrong }: { onUid: (uid: string) => void; onDenied: () => void; onWrong: () => void }) {
  const [permission, requestPermission] = useCameraPermissions();
  const done = useRef(false);
  const wrongAt = useRef(0);

  useEffect(() => {
    if (!permission) return;
    if (!permission.granted) {
      if (permission.canAskAgain) requestPermission().then((p) => !p.granted && onDenied());
      else onDenied();
    }
  }, [permission, requestPermission, onDenied]);

  const onScan = (r: BarcodeScanningResult) => {
    if (done.current) return;
    const uid = uidFromCard(r.data ?? "");
    if (!uid) {
      // Some other QR: say so, but not on every frame.
      if (Date.now() - wrongAt.current > 4000) {
        wrongAt.current = Date.now();
        onWrong();
      }
      return;
    }
    done.current = true;
    onUid(uid);
  };

  return (
    <View style={styles.scanBox}>
      {permission?.granted ? (
        <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ["qr"] }} onBarcodeScanned={onScan} />
      ) : null}
      <View style={[styles.scanCorner, { top: 10, left: 10, borderTopWidth: 4, borderLeftWidth: 4 }]} />
      <View style={[styles.scanCorner, { top: 10, right: 10, borderTopWidth: 4, borderRightWidth: 4 }]} />
      <View style={[styles.scanCorner, { bottom: 10, left: 10, borderBottomWidth: 4, borderLeftWidth: 4 }]} />
      <View style={[styles.scanCorner, { bottom: 10, right: 10, borderBottomWidth: 4, borderRightWidth: 4 }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  pressed: { transform: [{ scale: 0.97 }] },
  choice: {
    minHeight: 68,
    borderRadius: 18,
    backgroundColor: "rgba(253,251,247,0.95)",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    paddingHorizontal: 18,
  },
  choiceSoft: { backgroundColor: "rgba(0,0,0,0.38)", borderWidth: 1.5, borderColor: "rgba(255,255,255,0.7)" },
  choiceText: { fontFamily: font.bodyBold, fontSize: 22, color: color.maroon, textAlign: "center", flexShrink: 1 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12, justifyContent: "center" },
  langTile: {
    width: "46%",
    // A fixed height, not aspectRatio: inside this wrapping row Android's
    // layout ignored the ratio, sized each tile from its text and pinned
    // Bengali and Urdu to the bottom edge (emulator bounds, 11 Dec 2026).
    height: 104,
    borderRadius: 20,
    backgroundColor: "rgba(253,251,247,0.95)",
    alignItems: "center",
    justifyContent: "center",
  },
  tileOn: { borderWidth: 3, borderColor: color.gold },
  langText: { fontFamily: font.bodyBold, fontSize: 28, color: color.maroon, textAlign: "center" },
  boxes: { flexDirection: "row", justifyContent: "center", gap: 12 },
  boxGroup: { flexDirection: "row", gap: 4 },
  box: {
    width: 30,
    height: 42,
    borderRadius: 8,
    backgroundColor: "rgba(0,0,0,0.35)",
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.55)",
    alignItems: "center",
    justifyContent: "center",
  },
  boxFull: { backgroundColor: "rgba(253,251,247,0.95)", borderColor: color.gold },
  boxText: { fontFamily: font.bodyBold, fontSize: 22, color: color.maroon },
  pad: { flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "center" },
  key: {
    width: "30%",
    height: 56,
    borderRadius: 14,
    backgroundColor: "rgba(253,251,247,0.95)",
    alignItems: "center",
    justifyContent: "center",
  },
  keyOk: { backgroundColor: color.maroon },
  keyText: { fontFamily: font.bodyBold, fontSize: 26, color: color.maroon },
  input: {
    height: 60,
    borderRadius: 16,
    backgroundColor: "rgba(253,251,247,0.97)",
    borderWidth: 2,
    borderColor: "transparent",
    paddingHorizontal: 18,
    fontFamily: font.bodySemibold,
    fontSize: 21,
    color: color.ink,
  },
  eye: { position: "absolute", right: 16, top: 19 },
  big: { height: 62, borderRadius: 18, backgroundColor: color.maroon, alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderColor: color.gold },
  bigText: { fontFamily: font.bodyBold, fontSize: 21, color: color.white, textAlign: "center" },
  pills: { flexDirection: "row", justifyContent: "center", gap: 8 },
  pill: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 18, backgroundColor: "rgba(0,0,0,0.4)", borderWidth: 1, borderColor: "rgba(255,255,255,0.6)" },
  pillOn: { backgroundColor: color.goldWash, borderColor: color.gold },
  pillText: { fontFamily: font.bodySemibold, fontSize: 16, color: color.white },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "center" },
  chip: { width: 46, height: 46, borderRadius: 12, backgroundColor: "rgba(253,251,247,0.95)", alignItems: "center", justifyContent: "center" },
  chipWide: { width: 82 },
  chipText: { fontFamily: font.bodyBold, fontSize: 17, color: color.maroon },
  school: { padding: 14, borderRadius: 14, backgroundColor: "rgba(253,251,247,0.96)" },
  schoolName: { fontFamily: font.bodyBold, fontSize: 17, color: color.ink },
  schoolCentre: { fontFamily: font.body, fontSize: 13, color: color.inkMuted, marginTop: 2 },
  hint: { fontFamily: font.bodySemibold, fontSize: 16, color: color.white, textAlign: "center", backgroundColor: "rgba(0,0,0,0.45)", borderRadius: 12, paddingVertical: 8, paddingHorizontal: 12 },
  missing: { alignSelf: "center", paddingHorizontal: 18, paddingVertical: 10, borderRadius: 18, backgroundColor: "rgba(0,0,0,0.4)" },
  missingText: { fontFamily: font.bodySemibold, fontSize: 16, color: color.white },
  scanBox: { width: "88%", aspectRatio: 1.4, alignSelf: "center", borderRadius: 18, overflow: "hidden", backgroundColor: "rgba(0,0,0,0.5)" },
  scanCorner: { position: "absolute", width: 40, height: 40, borderColor: color.gold },
});
