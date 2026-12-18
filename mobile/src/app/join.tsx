import { useEffect, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { CircleX, Hourglass, KeyRound } from "lucide-react-native";
import { Btn } from "@/components/kit";
import { DoorBar, Notice, Refusal, grouped, st } from "@/components/doorKit";
import { api } from "@/lib/api";
import { useDoorWatch } from "@/lib/door";
import { step } from "@/lib/doorlog";
import { deviceId } from "@/lib/session";
import { color } from "@/theme";
import { useT } from "@/lib/lang";

/**
 * The family's own link — kidsset://join?c=<code>, opened from
 * www.kidskolkata.org/j/<code> (src/app/j/[code]/page.tsx).
 *
 * One screen, one button: the child's User ID is already here, and Join files
 * the request from this phone (/door/join). The office approves in the Claims
 * tab, and useDoorWatch signs the phone in — with no password to choose
 * (Umar, 19 Dec 2026).
 */
type Look = { ok: true; uid: string; name: string; onApp: boolean } | { ok: false; message?: string };

export default function Join() {
  const t = useT();
  const code = String(useLocalSearchParams<{ c?: string }>().c ?? "");
  const { door, opening, again } = useDoorWatch();
  const [look, setLook] = useState<Look | null>(null);
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);

  useEffect(() => {
    step("join.view", code ? null : "no_code");
    api<Look>("/door/join", { method: "POST", body: { code, look: true }, retry: true })
      .then(setLook)
      .catch(() => setLook({ ok: false, message: "No connection. Check the internet and try again." }));
  }, [code]);

  async function join() {
    setBusy(true);
    setRefusal(null);
    try {
      const r = await api<{ ok: boolean; message?: string }>("/door/join", {
        method: "POST",
        body: { code, deviceId: await deviceId() },
        retry: true,
      });
      step("join.send", r.ok ? "ok" : "refused");
      if (r.ok) again();
      else setRefusal(r.message ?? "That did not go through. Try again.");
    } catch {
      step("join.send", "offline");
      setRefusal("No connection. Check the internet and try again.");
    }
    setBusy(false);
  }

  const waiting = door?.state === "waiting";
  const refused = door?.state === "refused" ? door : null;

  return (
    <View style={{ flex: 1, backgroundColor: color.cream }}>
      <DoorBar title="Join the KIDS app" />
      <ScrollView contentContainerStyle={st.body}>
        {opening || door?.state === "ready" ? (
          <Notice icon={<KeyRound size={20} color={color.teal} />} title="Approved by KIDS" tone="teal">
            {t("Opening your account…")}
          </Notice>
        ) : waiting ? (
          <>
            <Notice icon={<Hourglass size={20} color={color.maroon} />} title="Your request is with the KIDS office">
              {t("When they approve it, this app opens your account by itself. You can close the app — it opens next time you do.")}
            </Notice>
            <Text style={st.lead}>User ID {grouped(door.uid)}</Text>
          </>
        ) : !look ? (
          <Text style={st.lead}>{t("Loading…")}</Text>
        ) : !look.ok ? (
          <>
            <Refusal message={t(look.message ?? "This link is not right. Ask the KIDS office to send it again.")} />
            <Btn label={t("Sign in")} kind="outline" onPress={() => router.replace("/sign-in")} />
          </>
        ) : look.onApp ? (
          <>
            <Text style={st.lead}>{t("You are already on the app. Sign in with your User ID and password, or ask the KIDS office.")}</Text>
            <Btn label={t("Sign in")} onPress={() => router.replace({ pathname: "/sign-in", params: { id: look.uid } })} />
          </>
        ) : (
          <>
            {refused ? (
              <Notice icon={<CircleX size={20} color={color.maroon} />} title="The office did not approve your request" tone="maroon">
                {refused.reason ? t("They wrote: “{reason}”", { reason: refused.reason }) : t("Ask the KIDS office.")}
              </Notice>
            ) : null}
            <View style={{ gap: 4 }}>
              <Text style={st.lead}>{look.name}</Text>
              <Text style={[st.lead, { fontSize: 28, fontWeight: "700", letterSpacing: 2 }]}>{grouped(look.uid)}</Text>
            </View>
            <Text style={st.lead}>{t("Tap Join. The KIDS office will open your account on this phone. No password needed.")}</Text>
            {refusal ? <Refusal message={t(refusal)} /> : null}
            <Btn label={t(busy ? "Sending" : "Join")} kind="gold" busy={busy} onPress={join} />
          </>
        )}
      </ScrollView>
    </View>
  );
}
