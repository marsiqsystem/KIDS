import { Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { CalendarDays } from "lucide-react-native";
import { color, font, radius } from "@/theme";
import { dateLocale, useT } from "@/lib/lang";

/**
 * "Coming up" on Home, under the Next class card (6 Dec 2026) - the website's
 * src/components/app/UpcomingClasses.tsx. The server sends the classes of the
 * student's batches over the next two weeks, without the one the card already
 * shows. Draws nothing when there are none, and on a server too old to send
 * the list.
 */
export type UpcomingClass = { id: string; title: string; subject: string | null; startsAt: string; minutes: number };

const fmt = (iso: string, o: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(dateLocale(), { timeZone: "Asia/Kolkata", ...o }).format(new Date(iso));

export default function UpcomingClasses({ list }: { list: UpcomingClass[] | null | undefined }) {
  const t = useT();
  if (!list?.length) return null;
  return (
    <View style={s.card} accessibilityLabel={t("Classes coming up")}>
      <View style={s.head}>
        <CalendarDays size={14} color={color.maroon} />
        <Text style={s.headText}>{t("Coming up")}</Text>
      </View>
      {list.map((c, i) => (
        <Pressable
          key={c.id}
          onPress={() => router.push({ pathname: "/class/[id]", params: { id: c.id } })}
          style={[s.row, i > 0 && s.rule]}
          accessibilityRole="button"
          accessibilityLabel={`${c.title}, ${fmt(c.startsAt, { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit", hour12: true })}`}
        >
          <Text style={s.day}>{fmt(c.startsAt, { weekday: "short", day: "numeric", month: "short" })}</Text>
          <View style={{ flex: 1 }}>
            <Text style={s.title} numberOfLines={1}>
              {c.title}
            </Text>
            <Text style={s.when}>
              {fmt(c.startsAt, { hour: "numeric", minute: "2-digit", hour12: true })}
              {c.subject ? ` · ${c.subject}` : ""} · {t("{n} min", { n: c.minutes })}
            </Text>
          </View>
        </Pressable>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: "#FFFFFF", borderRadius: radius.xl, borderWidth: 1, borderColor: "#EFE5D3", paddingHorizontal: 16, paddingVertical: 12, gap: 4 },
  head: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 2 },
  headText: { fontFamily: font.bodySemibold, fontSize: 12, letterSpacing: 0.8, textTransform: "uppercase", color: color.maroon },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 9 },
  rule: { borderTopWidth: 1, borderTopColor: "#EFE5D3" },
  day: { minWidth: 78, fontFamily: font.bodyBold, fontSize: 13, color: color.maroon },
  title: { fontFamily: font.bodySemibold, fontSize: 15, color: "#2B1A1C" },
  when: { fontFamily: font.body, fontSize: 12.5, color: "#6B5B5D" },
});
