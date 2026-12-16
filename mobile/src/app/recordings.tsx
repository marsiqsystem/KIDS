import { View } from "react-native";
import { router } from "expo-router";
import { PlayCircle, VideoOff } from "lucide-react-native";
import { Card, Empty, Head, Loading, Offline, Row, Screen } from "@/components/kit";
import { useScreen } from "@/hooks/useScreen";
import { color } from "@/theme";
import { dateLocale, useT } from "@/lib/lang";

/**
 * Every recorded class this student may watch again — the website's
 * /app/recordings. One row per class; the class screen plays its parts.
 */
type RecordingsModel = { classes: { id: string; title: string; subject: string | null; startsAt: string; minutes: number }[] };

const day = (iso: string) => new Intl.DateTimeFormat(dateLocale(), { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short" }).format(new Date(iso));

export default function Recordings() {
  const { data, failed, refresh, refreshing } = useScreen<RecordingsModel>("/recordings");
  const t = useT();
  return (
    <View style={{ flex: 1, backgroundColor: color.cream }}>
      <Head title={t("Recordings")} />
      {!data ? (
        failed ? <Offline show /> : <Loading />
      ) : (
        <Screen onRefresh={refresh} refreshing={refreshing}>
          {data.classes.length === 0 ? (
            <Card tone="dashed">
              <Empty title={t("No recordings yet")} line={t("Every live class is recorded. It appears here after the class ends.")} icon={<VideoOff size={30} color={color.teal} />} />
            </Card>
          ) : (
            data.classes.map((c) => (
              <Row
                key={c.id}
                icon={<PlayCircle size={22} color={color.maroon} />}
                title={c.title}
                line={`${c.subject ? `${c.subject} · ` : ""}${day(c.startsAt)} · ${t("{n} min", { n: c.minutes })}`}
                onPress={() => router.push({ pathname: "/class/[id]", params: { id: c.id } })}
              />
            ))
          )}
        </Screen>
      )}
    </View>
  );
}
