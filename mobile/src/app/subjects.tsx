import { View, Text } from "react-native";
import { router } from "expo-router";
import { Card, Empty, Head, Loading, Offline, Screen, s } from "@/components/kit";
import SubjectChooser, { type Offer } from "@/components/SubjectChooser";
import { useScreen } from "@/hooks/useScreen";
import { color } from "@/theme";
import { useT } from "@/lib/lang";

/**
 * My subjects — the chooser with today's choice ticked. Dropping a subject
 * keeps its answers: a child who comes back to it finds their history waiting.
 */
type SubjectsModel = { noStream: boolean; perDay: number; offer: Offer[]; chosen: string[] };

export default function Subjects() {
  const { data, failed } = useScreen<SubjectsModel>("/subjects");
  const t = useT();
  return (
    <View style={{ flex: 1, backgroundColor: color.cream }}>
      <Head title={t("My subjects")} />
      {!data ? (
        failed ? <Offline show /> : <Loading />
      ) : (
        <Screen>
          {data.noStream ? (
            <Card tone="dashed">
              <Empty title={t("Your stream is not on file")} line={t("Ask the office to add Arts, Commerce or Science, then your subjects appear here.")} />
            </Card>
          ) : (
            <>
              <Text style={s.line}>
                {t("{n} new questions a day, spread across what you choose. Dropping a subject keeps your answers.", { n: data.perDay })}
              </Text>
              <SubjectChooser key={data.chosen.join("|")} offer={data.offer} chosen={data.chosen} cta={t("Save my subjects")} onSaved={() => router.back()} />
            </>
          )}
        </Screen>
      )}
    </View>
  );
}
