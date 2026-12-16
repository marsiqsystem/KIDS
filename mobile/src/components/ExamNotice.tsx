import { useEffect, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { api } from "@/lib/api";
import { color, font, radius } from "@/theme";
import { useT } from "@/lib/lang";

/**
 * The popup that greets the app when it opens (12 Dec 2026: the Phase 2 exam
 * moved to 3 January). The words come from the server (GET /api/m/v1/notice,
 * src/lib/exam-notice.ts in the website), so they can change, or the popup be
 * taken down, without an app update. Shown once each time the app is opened.
 * No answer from the server: no popup, the app runs as it is.
 */
type Notice = { id: string; label: string; title: string; date: string; body: string };

export default function ExamNotice() {
  const [notice, setNotice] = useState<Notice | null>(null);
  const t = useT();

  useEffect(() => {
    api<{ notice: Notice | null }>("/notice")
      .then((r) => setNotice(r.notice ?? null))
      .catch(() => {});
  }, []);

  if (!notice) return null;
  const close = () => setNotice(null);

  return (
    <Modal transparent animationType="fade" visible onRequestClose={close} statusBarTranslucent>
      <View style={st.back}>
        <View style={st.card} accessibilityRole="alert">
          <Text style={st.label}>{t(notice.label).toUpperCase()}</Text>
          <View style={st.inner}>
            <Text style={st.title}>{t(notice.title)}</Text>
            <Text style={st.newDate}>{t("NEW DATE")}</Text>
            <View style={st.dateBox}>
              <Text style={st.date}>{t(notice.date)}</Text>
            </View>
            <Text style={st.body}>{t(notice.body)}</Text>
            <Pressable onPress={close} style={st.btn} accessibilityRole="button">
              <Text style={st.btnText}>{t("OK, got it")}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  back: { flex: 1, backgroundColor: "rgba(0,0,0,0.75)", alignItems: "center", justifyContent: "center", padding: 18 },
  card: { width: "100%", maxWidth: 460, backgroundColor: color.cream, borderRadius: radius.xl, borderWidth: 3, borderColor: color.gold, overflow: "hidden" },
  label: { backgroundColor: color.maroon, color: color.cream, fontFamily: font.bodyBold, fontSize: 13, letterSpacing: 2, textAlign: "center", paddingVertical: 12 },
  inner: { padding: 20, alignItems: "stretch" },
  title: { fontFamily: font.bodyBold, fontSize: 22, lineHeight: 28, color: color.maroonDeep, textAlign: "center" },
  newDate: { fontFamily: font.bodyBold, fontSize: 13, letterSpacing: 1.5, color: color.maroon, textAlign: "center", marginTop: 16 },
  dateBox: { marginTop: 6, backgroundColor: color.goldWash, borderWidth: 2, borderColor: color.gold, borderRadius: radius.lg, paddingVertical: 12, paddingHorizontal: 8 },
  date: { fontFamily: font.bodyBold, fontSize: 25, lineHeight: 31, color: color.maroon, textAlign: "center" },
  body: { fontFamily: font.bodySemibold, fontSize: 16, lineHeight: 23, color: color.maroonDeep, textAlign: "center", marginTop: 16 },
  btn: { marginTop: 18, backgroundColor: color.maroon, borderRadius: radius.md, paddingVertical: 14, alignItems: "center" },
  btnText: { fontFamily: font.bodyBold, fontSize: 16, color: color.cream },
});
