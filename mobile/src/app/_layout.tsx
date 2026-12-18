import { useEffect } from "react";
import { View } from "react-native";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useFonts, PlayfairDisplay_600SemiBold } from "@expo-google-fonts/playfair-display";
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from "@expo-google-fonts/inter";
// Bengali, Hindi and Urdu in the guided entry (src/udaan/script.ts).
import { NotoSansBengali_600SemiBold, NotoSansBengali_700Bold } from "@expo-google-fonts/noto-sans-bengali";
import { NotoSansDevanagari_600SemiBold, NotoSansDevanagari_700Bold } from "@expo-google-fonts/noto-sans-devanagari";
import { NotoNaskhArabic_600SemiBold, NotoNaskhArabic_700Bold } from "@expo-google-fonts/noto-naskh-arabic";
import { SessionProvider, useSession } from "@/lib/session";
import { usePush } from "@/lib/push";
import UpdateGate from "@/components/UpdateGate";
import ExamNotice from "@/components/ExamNotice";
import Launch from "@/components/Launch";
import { color } from "@/theme";
import { lockUpright } from "@/lib/orientation";

// The phone's own splash (one flat colour, the figure in the middle) is held
// only until the first frame; then <Launch> spreads the icon across the page
// and stays until the fonts are in and the phone knows whether anyone is
// signed in, so the first screen under it is the right one in the right type.
SplashScreen.preventAutoHideAsync();
// Upright everywhere; only a live class lets go (src/lib/orientation.ts).
lockUpright();

export default function Root() {
  const [fontsLoaded] = useFonts({
    PlayfairDisplay_600SemiBold,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    NotoSansBengali_600SemiBold,
    NotoSansBengali_700Bold,
    NotoSansDevanagari_600SemiBold,
    NotoSansDevanagari_700Bold,
    NotoNaskhArabic_600SemiBold,
    NotoNaskhArabic_700Bold,
  });
  useEffect(() => {
    SplashScreen.hideAsync();
  }, []);
  return (
    <SessionProvider>
      <View style={{ flex: 1, backgroundColor: "#0a1512" }}>
        <StatusBar style="light" />
        {fontsLoaded ? <Screens /> : null}
        <Opening fonts={fontsLoaded} />
      </View>
    </SessionProvider>
  );
}

function Opening({ fonts }: { fonts: boolean }) {
  const { loading } = useSession();
  return <Launch ready={fonts && !loading} />;
}

/**
 * Two worlds, chosen by the session: the front door when nobody is signed in,
 * the app when somebody is. Stack.Protected moves the phone between them by
 * itself — sign in and the door disappears; sign out, or be moved off this
 * phone, and the app does.
 */
function Screens() {
  const { loading, token, mustChange } = useSession();
  usePush();

  if (loading) return null;

  return (
    <UpdateGate>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.cream } }}>
        <Stack.Protected guard={!token}>
          <Stack.Screen name="guide" options={{ animation: "fade" }} />
          <Stack.Screen name="sign-in" />
          <Stack.Screen name="claim" />
          <Stack.Screen name="register" />
          <Stack.Screen name="ask" />
          <Stack.Screen name="find-id" />
          <Stack.Screen name="join" />
        </Stack.Protected>
        {/* A one-time password: nothing but choosing one's own. */}
        <Stack.Protected guard={Boolean(token) && mustChange}>
          <Stack.Screen name="choose-password" />
        </Stack.Protected>
        <Stack.Protected guard={Boolean(token) && !mustChange}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="notices" />
          <Stack.Screen name="subjects" />
          <Stack.Screen name="password" />
          <Stack.Screen name="set" />
          <Stack.Screen name="summary" />
          <Stack.Screen name="chapter/[key]" />
          <Stack.Screen name="practice/[key]" />
          <Stack.Screen name="paper/online" />
          <Stack.Screen name="paper/written" />
          <Stack.Screen name="sit" options={{ animation: "fade" }} />
          <Stack.Screen name="room" />
          <Stack.Screen name="class/[id]" />
          <Stack.Screen name="recordings" />
          <Stack.Screen name="delete-account" />
          <Stack.Screen name="details" />
        </Stack.Protected>
      </Stack>
      <ExamNotice />
    </UpdateGate>
  );
}
