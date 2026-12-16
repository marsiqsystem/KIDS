import { Linking, Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/Text";
import { router } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Constants from "expo-constants";
import * as Application from "expo-application";
import * as Updates from "expo-updates";
import { Bell, BookOpen, Check, Flame, KeyRound, Languages, LogOut, Mail, PencilLine, ShieldCheck, Smartphone, Trash2 } from "lucide-react-native";
import { Btn, Card, Loading, Offline, Row, Screen, s } from "@/components/kit";
import { useScreen } from "@/hooks/useScreen";
import { useSession } from "@/lib/session";
import { color, font } from "@/theme";
import { LANGS, LANG_NAME, setLang, useLang, useT } from "@/lib/lang";

/**
 * Profile. Redesign board 07, 3A — identity, not settings.
 *
 * Everything under "On file" is the register read back; nothing here edits it.
 * The one door to change it is "My details are wrong", which files a request
 * the office decides (the website's screen, for now).
 */
type ProfileModel = {
  name: string;
  uid: string;
  onFile: { cls: string; school: string; centre: string; medium: string };
  coaching: { name: string; started: boolean; week: number | null; weeks: number; batchSize: number; startsOn: string; progress: number } | null;
  unread: number;
  subjects: { chosen: number; questions: number };
  phones: { label: string; lastSeen: string; current: boolean }[];
  office: { email: string; reg: string };
};

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

export default function Profile() {
  const { data, failed, refreshing, refresh } = useScreen<ProfileModel>("/profile");
  const { signOut } = useSession();
  const insets = useSafeAreaInsets();
  const t = useT();
  const lang = useLang();
  if (!data) return failed ? <Screen onRefresh={refresh} refreshing={refreshing}><Offline show /></Screen> : <Loading />;

  return (
    <Screen pad={false} top={color.maroon} onRefresh={refresh} refreshing={refreshing}>
      <LinearGradient colors={[color.maroon, color.maroonDeep]} style={[styles.hero, { paddingTop: insets.top + 18 }]}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{initials(data.name)}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.name} accessibilityRole="header">
            {data.name}
          </Text>
          <Text style={styles.uid}>{data.uid.replace(/(\d{3})(?=\d)/g, "$1 ")}</Text>
        </View>
      </LinearGradient>

      <View style={{ paddingHorizontal: 16, gap: 12 }}>
        <Offline show={failed} />
        {/* "Your coaching" — board 13, 2D: the week, the batch, the start. */}
        {data.coaching ? (
          <Card tone="gold">
            <Text style={s.label}>{t("Your coaching")}</Text>
            <Text style={[s.h, { marginTop: 4 }]}>{data.coaching.name}</Text>
            <View style={{ flexDirection: "row", marginTop: 10 }}>
              {(
                [
                  [String(data.coaching.week ?? "—"), t("week of {n}", { n: data.coaching.weeks })],
                  [String(data.coaching.batchSize), t("in your batch")],
                  [data.coaching.startsOn, data.coaching.started ? t("started") : t("starts")],
                ] as const
              ).map(([n, label]) => (
                <View key={label} style={{ flex: 1 }}>
                  <Text style={styles.coachN}>{n}</Text>
                  <Text style={s.meta}>{label}</Text>
                </View>
              ))}
            </View>
            <View style={styles.coachBar}>
              <View style={[styles.coachFill, { width: `${data.coaching.progress}%` }]} />
            </View>
            <Text style={s.line}>{t("Your teacher and your classes are on Home.")}</Text>
          </Card>
        ) : null}
        <Card>
          <Text style={[s.label, { marginBottom: 8 }]}>{t("On file")}</Text>
          {(
            [
              [t("Class"), data.onFile.cls],
              [t("School"), data.onFile.school],
              [t("Centre"), data.onFile.centre],
              [t("Medium"), data.onFile.medium],
            ] as const
          ).map(([k, v]) => (
            <View key={k} style={styles.fact}>
              <Text style={styles.factK}>{k}</Text>
              <Text style={styles.factV}>{v}</Text>
            </View>
          ))}
        </Card>

        {/* The app's language: chosen on the way in, changed here (16 Dec 2026). */}
        <Card>
          <View style={styles.langHead}>
            <Languages size={18} color={color.maroon} />
            <Text style={s.label}>{t("Language")}</Text>
          </View>
          <View style={styles.langs}>
            {LANGS.map((l) => (
              <Pressable
                key={l}
                onPress={() => setLang(l)}
                style={[styles.lang, lang === l && styles.langOn]}
                accessibilityRole="button"
                accessibilityState={{ selected: lang === l }}
              >
                {lang === l ? <Check size={16} color={color.maroon} /> : null}
                <Text style={styles.langText}>{LANG_NAME[l]}</Text>
              </Pressable>
            ))}
          </View>
        </Card>

        <Row icon={<Bell size={20} color={color.maroon} />} title={t("Notices")} count={data.unread} onPress={() => router.push("/notices")} />
        <Row
          icon={<BookOpen size={20} color={color.maroon} />}
          title={t("My subjects")}
          line={data.subjects.chosen ? t("{n} chosen · {q} questions", { n: data.subjects.chosen, q: data.subjects.questions }) : t("None chosen yet")}
          onPress={() => router.push("/subjects")}
        />
        <Row icon={<KeyRound size={20} color={color.maroon} />} title={t("Change my password")} onPress={() => router.push("/password")} />
        <Row
          icon={<PencilLine size={20} color={color.maroon} />}
          title={t("My details are wrong")}
          onPress={() => router.push("/details")}
        />
        <Row icon={<Trash2 size={20} color={color.maroon} />} title={t("Delete my account")} onPress={() => router.push("/delete-account")} />

        {/* Only once there is a second phone to show. */}
        {data.phones.length > 1 ? (
          <Card>
            <Text style={[s.label, { marginBottom: 8 }]}>{t("My phones")}</Text>
            {data.phones.map((p, i) => (
              <View key={i} style={styles.phone}>
                <Smartphone size={18} color={color.inkMuted} />
                <View style={{ flex: 1 }}>
                  <Text style={s.rowTitle}>{p.label}</Text>
                  <Text style={s.rowLine}>
                    {t("Last seen {date}", { date: new Date(p.lastSeen).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) })}
                  </Text>
                </View>
                {p.current ? <Text style={styles.thisPhone}>{t("This phone")}</Text> : null}
              </View>
            ))}
            <Text style={s.line}>{t("Not yours? Change your password now.")}</Text>
          </Card>
        ) : null}

        <Card style={{ gap: 12 }}>
          <View style={styles.keeps}>
            {(
              [
                [Flame, t("Streak kept")],
                [ShieldCheck, t("Record kept")],
                [Smartphone, t("Phone freed")],
              ] as const
            ).map(([Icon, label]) => (
              <View key={label} style={styles.keep}>
                <Icon size={20} color={color.teal} />
                <Text style={s.line}>{label}</Text>
              </View>
            ))}
          </View>
          <Btn label={t("Sign out")} kind="outline" icon={<LogOut size={18} color={color.maroon} />} onPress={signOut} />
          <Text style={[s.line, { textAlign: "center" }]}>{t("Signing out frees this phone for another student.")}</Text>
        </Card>

        <Text style={[s.label, { marginTop: 4 }]}>{t("Contact KIDS")}</Text>
        <Row icon={<Mail size={20} color={color.maroon} />} title={data.office.email} onPress={() => Linking.openURL(`mailto:${data.office.email}`)} />
        <Text style={[s.line, { textAlign: "center", fontSize: 11.5 }]}>
          {data.office.reg} · app {Constants.expoConfig?.version} ({Application.nativeBuildVersion})
          {Updates.updateId && !Updates.isEmbeddedLaunch ? ` · update ${Updates.updateId.slice(0, 6)}` : ""}
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  coachN: { fontFamily: font.display, fontSize: 22, color: color.maroon, fontVariant: ["tabular-nums"] },
  coachBar: { height: 6, borderRadius: 3, backgroundColor: color.creamMuted, marginVertical: 10, overflow: "hidden" },
  coachFill: { height: 6, backgroundColor: color.gold },
  hero: { flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 18, paddingBottom: 22, marginBottom: 2 },
  avatar: { width: 60, height: 60, borderRadius: 999, backgroundColor: color.gold, alignItems: "center", justifyContent: "center" },
  avatarText: { fontFamily: font.bodyBold, fontSize: 22, color: color.maroonDeep },
  name: { fontFamily: font.display, fontSize: 22, lineHeight: 27, color: color.cream },
  uid: { marginTop: 2, fontFamily: font.bodySemibold, fontSize: 15, letterSpacing: 1.5, color: color.goldLight, fontVariant: ["tabular-nums"] },
  fact: { flexDirection: "row", gap: 12, paddingVertical: 7, borderTopWidth: 1, borderTopColor: color.creamMuted },
  factK: { width: 72, fontFamily: font.body, fontSize: 13, color: color.inkMuted },
  factV: { flex: 1, fontFamily: font.bodyMedium, fontSize: 14, color: color.ink },
  phone: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8 },
  thisPhone: { fontFamily: font.bodySemibold, fontSize: 11, color: color.teal },
  keeps: { flexDirection: "row", justifyContent: "space-around" },
  keep: { alignItems: "center", gap: 4 },
  langHead: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 10 },
  langs: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  lang: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    height: 44,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: color.creamMuted,
    backgroundColor: color.cream,
  },
  langOn: { borderColor: color.gold, backgroundColor: color.goldWash },
  langText: { fontSize: 17, color: color.maroon, fontWeight: "600" },
});
