import { useEffect } from "react";
import { useRouter } from "expo-router";
import { Tabs } from "expo-router/js-tabs";
import { Award, BookOpen, CircleUser, FilePenLine, House } from "lucide-react-native";
import { isSitting } from "@/lib/sitting";
import { color, font } from "@/theme";
import { useT } from "@/lib/lang";

/**
 * The five tabs. Redesign board 01 — the website's TabBar, natively.
 *
 * Exam is permanent: on the one morning it matters, a nervous child already
 * knows where to look. Its gold dot (a paper open now) arrives with the exam
 * itself, in phase 4.
 */
export default function TabsLayout() {
  // A paper still running on this phone (the app was killed in the middle of
  // it): open on the paper, never on Home. The Exam tab reopens it by itself.
  const router = useRouter();
  const t = useT();
  useEffect(() => {
    if (isSitting()) router.navigate("/exam");
  }, [router]);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: color.maroon,
        tabBarInactiveTintColor: color.inkMuted,
        tabBarStyle: { backgroundColor: color.white, borderTopColor: color.creamMuted, minHeight: 64 },
        tabBarLabelStyle: { fontFamily: font.bodyMedium, fontSize: 10.5 },
        sceneStyle: { backgroundColor: color.cream },
      }}
    >
      <Tabs.Screen name="index" options={{ title: t("Home"), tabBarIcon: ({ color: c }) => <House size={24} strokeWidth={1.9} color={c} /> }} />
      <Tabs.Screen name="learn" options={{ title: t("Learn"), tabBarIcon: ({ color: c }) => <BookOpen size={24} strokeWidth={1.9} color={c} /> }} />
      <Tabs.Screen name="exam" options={{ title: t("Exam"), tabBarIcon: ({ color: c }) => <FilePenLine size={24} strokeWidth={1.9} color={c} /> }} />
      <Tabs.Screen name="record" options={{ title: t("Record"), tabBarIcon: ({ color: c }) => <Award size={24} strokeWidth={1.9} color={c} /> }} />
      <Tabs.Screen name="profile" options={{ title: t("Profile"), tabBarIcon: ({ color: c }) => <CircleUser size={24} strokeWidth={1.9} color={c} /> }} />
    </Tabs>
  );
}
