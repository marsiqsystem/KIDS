import { useEffect, useMemo, useState } from "react";
import { router } from "expo-router";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Check, CircleX, Hourglass, KeyRound, Search } from "lucide-react-native";
import { Btn } from "@/components/kit";
import { DobFields, DoorBar, Field, Notice, Refusal, grouped, st } from "@/components/doorKit";
import { api } from "@/lib/api";
import { useDoorWatch } from "@/lib/door";
import { step as logStep } from "@/lib/doorlog";
import { findSchools } from "@/lib/school-search";
import { deviceId } from "@/lib/session";
import { color, font, radius } from "@/theme";
import { useT } from "@/lib/lang";

/**
 * "New to KIDS — register." Board 03, 2C–2E — the website's RegisterScreen,
 * natively. One screen with four faces, because to the family it is one
 * thing: where is my registration up to.
 *
 *   form      who you are → your school → send
 *   pending   with the office; this app opens by itself when they approve
 *   approved  the new User ID, and the app signs itself in (useDoorWatch)
 *   rejected  the office's reason word for word, and the way on
 *
 * It creates an APPLICATION, not a student. The school is chosen from the
 * register's own list, never typed, so registration cannot introduce a new
 * spelling. The password is chosen after approval: a password typed before
 * anyone has checked the application would be a secret for a child who may not
 * exist.
 *
 * "Other" on the class list is for KIDS staff, school teachers and core
 * members (Rizwan Sir's idea, 9 Nov 2026): no date of birth, no school, a
 * phone number the office can ring, and the class whose app they want to see.
 * The office approves them into a demo account that is never counted.
 */
type School = { centre_code: string; school_code: string; school_name: string; centre_name: string };
/** Already on the register (26 Nov 2026): the way to their own account. */
type Way = { label: string; to: "claim" | "reset" | "ask" | "signin" };
type Refused = { field: string; message: string; next?: Way; uid?: string; notMe?: boolean };
const CLASSES = ["IX", "X", "XI", "XII"];
const OTHER = "OTHER";
const STREAMS = ["Arts", "Commerce", "Science"];

export default function Register() {
  const t = useT();
  const { application, door, opening, again } = useDoorWatch();
  const [fresh, setFresh] = useState(false);
  // What the screen is showing: the form, or where an application is up to.
  const face = opening || door?.state === "ready" ? "opening" : !fresh && application?.status ? application.status : "form";
  useEffect(() => logStep("register.view", face), [face]);

  if (opening || door?.state === "ready") {
    return (
      <Shell>
        <Notice icon={<KeyRound size={20} color={color.teal} />} title="You are on the KIDS register" tone="teal">
          {application?.uid ? `${t("Your User ID is {uid} — write it down.", { uid: grouped(application.uid) })} ` : ""}{t("Opening your account…")}
        </Notice>
      </Shell>
    );
  }
  if (application?.status === "pending" && !fresh) {
    return (
      <Shell>
        <Notice icon={<Hourglass size={20} color={color.maroon} />} title="Sent to the KIDS office">
          {t("When they approve it, this app opens your account by itself. You can close the app — it opens next time you do.")}
        </Notice>
        <Text style={st.lead}>
          {application.kind === "guest"
            ? `${application.name} · ${t("Staff / teacher")} · ${t("sees Class {c}", { c: application.class })}`
            : `${application.name} · ${t("Class {c}", { c: application.class })} · ${application.school_name}`}
        </Text>
      </Shell>
    );
  }
  if (application?.status === "rejected" && !fresh) {
    return (
      <Shell>
        <Notice icon={<CircleX size={20} color={color.maroon} />} title="The office did not approve this registration" tone="maroon">
          {application.reason ? t("They wrote: “{reason}”", { reason: application.reason }) : t("Check the details and send it again.")}
        </Notice>
        <Btn label={t("Register again")} kind="outline" onPress={() => setFresh(true)} />
      </Shell>
    );
  }
  return (
    <Form
      onSent={() => {
        setFresh(false);
        again();
      }}
    />
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <View style={{ flex: 1, backgroundColor: color.cream }}>
      <DoorBar title="Register" />
      <ScrollView contentContainerStyle={st.body}>{children}</ScrollView>
    </View>
  );
}

const STEPS = ["Who you are", "Your school", "Send"];
/** "Other" has no school to choose, so two steps: step 0, then step 2. */
const GUEST_STEPS = ["Who you are", "Send"];

function Form({ onSent }: { onSent: () => void }) {
  const t = useT();
  const [step, setStep] = useState(0);
  useEffect(() => logStep("register.step", String(step)), [step]);
  const [name, setName] = useState("");
  const [d, setD] = useState("");
  const [m, setM] = useState("");
  const [y, setY] = useState("");
  const [cls, setCls] = useState("");
  const [viewAs, setViewAs] = useState("");
  const [stream, setStream] = useState("");
  const [schools, setSchools] = useState<School[] | null>(null);
  const [query, setQuery] = useState("");
  const [school, setSchool] = useState<School | null>(null);
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<Refused | null>(null);

  // A student found already on the register goes to their own account.
  const goTo = (r: Refused) => {
    if (!r.next || !r.uid) return;
    const params = { id: r.uid };
    if (r.next.to === "signin") router.replace({ pathname: "/sign-in", params });
    else if (r.next.to === "claim") router.replace({ pathname: "/claim", params });
    else router.replace({ pathname: "/ask", params });
  };

  useEffect(() => {
    api<{ schools: School[] }>("/door/schools")
      .then((r) => setSchools(r.schools))
      .catch(() => setSchools([]));
  }, []);

  // Every school, never cut off (26 Nov 2026: a 40-row cap hid M to T).
  const shown = useMemo(() => findSchools(schools ?? [], query), [schools, query]);

  const guest = cls === OTHER;
  // A guest's stream belongs to the class they see the app as.
  const seen = guest ? viewAs : cls;
  const senior = seen === "XI" || seen === "XII";
  const steps = guest ? GUEST_STEPS : STEPS;
  const shownStep = guest ? (step === 0 ? 0 : 1) : step;

  async function send(notMe = false) {
    if (phone.replace(/\D/g, "").length < 10) {
      logStep("register.send", "phone_short");
      setRefusal({
        field: "phone",
        message: guest
          ? "Type your 10-digit mobile number, so the office can call you."
          : "Type your family's 10-digit mobile number, so the office can call if something is wrong.",
      });
      return;
    }
    if (!guest && !school) return;
    setBusy(true);
    setRefusal(null);
    try {
      const body = guest
        ? { name, class: OTHER, viewAs, stream: senior ? stream : "", guardianPhone: phone, deviceId: await deviceId() }
        : {
            name,
            day: d,
            month: m,
            year: y,
            class: cls,
            stream: senior ? stream : "",
            school: `${school!.centre_code}|${school!.school_code}`,
            guardianPhone: phone,
            deviceId: await deviceId(),
            notMe,
          };
      const r = await api<{ ok: boolean } & Partial<Refused>>("/door/register", {
        method: "POST",
        body,
        // The server takes a second send from this phone as the same application.
        retry: true,
      });
      logStep("register.send", r.ok ? (notMe ? "ok_not_me" : "ok") : `${r.field ?? "refused"}${r.next ? `:${r.next.to}` : ""}`);
      if (r.ok) onSent();
      else {
        setRefusal({
          field: r.field ?? "name",
          message: r.message ?? "That did not go through. Try again.",
          next: r.next,
          uid: r.uid,
          notMe: r.notMe,
        });
        setStep(r.field === "school" ? 1 : r.field === "phone" ? 2 : 0);
      }
    } catch {
      logStep("register.send", "offline");
      setRefusal({ field: "name", message: "No connection. Check the internet and try again." });
    }
    setBusy(false);
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: color.cream }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <DoorBar title="Register" />
      <View style={s.steps}>
        {steps.map((label, i) => (
          <View key={label} style={{ flex: 1, alignItems: "center", gap: 4 }}>
            <View style={[s.stepDot, i < shownStep && { backgroundColor: color.teal, borderColor: color.teal }, i === shownStep && { borderColor: color.maroon, backgroundColor: color.maroon }]}>
              {i < shownStep ? <Check size={12} color={color.white} /> : <Text style={[s.stepN, i === shownStep && { color: color.cream }]}>{i + 1}</Text>}
            </View>
            <Text style={[s.stepLabel, i === shownStep && { color: color.maroon }]}>{t(label)}</Text>
          </View>
        ))}
      </View>
      <ScrollView contentContainerStyle={st.body} keyboardShouldPersistTaps="handled">
        {step === 0 ? (
          <>
            <Field label="Your name" value={name} onChangeText={setName} autoCapitalize="words" placeholder={guest ? "Your full name" : "Student's own name, not the school"} bad={refusal?.field === "name"} />
            {guest ? null : <DobFields day={d} month={m} year={y} onDay={setD} onMonth={setM} onYear={setY} bad={refusal?.field === "dob"} />}
            <Text style={st.label}>{t("Class this year")}</Text>
            <Chips
              items={[...CLASSES, OTHER]}
              value={cls}
              onChange={(c) => {
                setCls(c);
                setStream("");
              }}
              format={(c) => (c === OTHER ? t("Other") : t("Class {c}", { c }))}
            />
            {guest ? (
              <>
                <Text style={st.hint}>
                  {t("For KIDS office staff, school teachers and core members. You see the app as a student of the class you choose below, and you are never counted as a student.")}
                </Text>
                <Text style={st.label}>{t("See the app as")}</Text>
                <Chips
                  items={CLASSES}
                  value={viewAs}
                  onChange={(c) => {
                    setViewAs(c);
                    setStream("");
                  }}
                  format={(c) => t("Class {c}", { c })}
                />
              </>
            ) : null}
            {senior ? (
              <>
                <Text style={st.label}>{t("Stream")}</Text>
                <Chips items={STREAMS} value={stream} onChange={setStream} />
              </>
            ) : null}
            {refusal ? (
              <Refusal message={refusal.message} next={refusal.uid ? refusal.next : undefined} onNext={refusal.uid ? () => goTo(refusal) : undefined} />
            ) : null}
            {/* Already on the register at ANOTHER school: the family may say it is a different child. */}
            {refusal?.notMe ? (
              <Btn label={t(busy ? "Sending" : "This is not me — send my registration")} kind="outline" busy={busy} onPress={() => send(true)} />
            ) : null}
            {/* Always tappable: a Next that silently does nothing reads as broken.
                If something is missing, it says what. */}
            <Btn
              label={t("Next")}
              onPress={() => {
                const missing =
                  name.trim().length < 2
                    ? { field: "name", message: guest ? "Type your full name." : "Type the student's own name here, not the school's name." }
                    : !cls
                      ? { field: "class", message: "Choose the class you are in this year." }
                      : guest && !viewAs
                        ? { field: "class", message: "Choose which class's app you want to see." }
                        : !guest && (!d || !m || y.length !== 4)
                          ? { field: "dob", message: "Type your date of birth as day, month and a 4-digit year." }
                          : senior && !stream
                            ? { field: "class", message: "Choose the stream." }
                            : null;
                setRefusal(missing);
                if (!missing) setStep(guest ? 2 : 1);
              }}
            />
            {guest ? null : <Btn label={t("Sat a KIDS exam before? Find my User ID")} kind="quiet" onPress={() => router.push("/find-id")} />}
          </>
        ) : step === 1 ? (
          <>
            <Text style={st.lead}>{t("Choose your school from the list. If it is not there, ask your teacher to contact KIDS.")}</Text>
            <View style={s.search}>
              <Search size={20} color={color.inkMuted} />
              <TextInput value={query} onChangeText={setQuery} placeholder={t("Search your school")} placeholderTextColor={color.inkFaint} style={s.searchInput} accessibilityLabel={t("Search your school")} />
            </View>
            {schools === null ? <Text style={st.hint}>{t("Loading the schools…")}</Text> : null}
            {shown.map((sc) => {
              const on = school?.centre_code === sc.centre_code && school?.school_code === sc.school_code;
              return (
                <Pressable key={`${sc.centre_code}|${sc.school_code}`} onPress={() => setSchool(sc)} style={[s.school, on && s.schoolOn]} accessibilityState={{ selected: on }}>
                  {/* With its centre: some schools sit at more than one. */}
                  <View style={{ flex: 1 }}>
                    <Text style={[s.schoolName, on && { color: color.maroon }]}>{sc.school_name}</Text>
                    <Text style={st.hint}>{sc.centre_name}</Text>
                  </View>
                  {on ? <Check size={18} color={color.maroon} /> : null}
                </Pressable>
              );
            })}
            {refusal?.field === "school" ? <Refusal message={refusal.message} /> : null}
            <View style={{ flexDirection: "row", gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Btn label={t("Back")} kind="outline" onPress={() => setStep(0)} />
              </View>
              <View style={{ flex: 1.4 }}>
                <Btn label={t("Next")} onPress={() => (school ? setStep(2) : setRefusal({ field: "school", message: "Tap your school in the list." }))} />
              </View>
            </View>
          </>
        ) : (
          <>
            <View style={s.review}>
              <Text style={st.label}>{t("You are sending")}</Text>
              <Text style={st.lead}>{name}</Text>
              {guest ? (
                <Text style={st.hint}>
                  {t("Staff / teacher")} · {t("sees Class {c}", { c: viewAs })}
                  {senior ? ` · ${stream}` : ""}
                </Text>
              ) : (
                <>
                  <Text style={st.hint}>
                    {t("Born {date}", { date: `${d}-${m}-${y}` })} · {t("Class {c}", { c: cls })}
                    {senior ? ` · ${stream}` : ""}
                  </Text>
                  <Text style={st.hint}>
                    {school?.school_name} · {school?.centre_name}
                  </Text>
                </>
              )}
            </View>
            {guest ? (
              <Field label="Your mobile number" value={phone} onChangeText={(v) => setPhone(v.replace(/[^\d+ ]/g, ""))} keyboardType="phone-pad" placeholder="10 digits" hint="The office calls this number to check it is you." bad={refusal?.field === "phone"} />
            ) : (
              <Field label="Family mobile number" value={phone} onChangeText={(v) => setPhone(v.replace(/[^\d+ ]/g, ""))} keyboardType="phone-pad" placeholder="10 digits" hint="So the office can call if something does not match." bad={refusal?.field === "phone"} />
            )}
            {refusal ? <Refusal message={refusal.message} /> : null}
            <View style={{ flexDirection: "row", gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Btn label={t("Back")} kind="outline" onPress={() => setStep(guest ? 0 : 1)} />
              </View>
              <View style={{ flex: 1.4 }}>
                <Btn label={t(busy ? "Sending" : "Send to KIDS")} busy={busy} onPress={() => send()} />
              </View>
            </View>
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Chips({ items, value, onChange, format }: { items: string[]; value: string; onChange: (v: string) => void; format?: (v: string) => string }) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {items.map((it) => {
        const on = it === value;
        return (
          <Pressable key={it} onPress={() => onChange(it)} style={[s.chip, on && s.chipOn]} accessibilityState={{ selected: on }}>
            <Text style={[s.chipText, on && { color: color.cream }]}>{format ? format(it) : it}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  steps: { flexDirection: "row", paddingHorizontal: 12, paddingVertical: 12, backgroundColor: color.white, borderBottomWidth: 1, borderBottomColor: color.creamMuted },
  stepDot: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: color.dash, alignItems: "center", justifyContent: "center" },
  stepN: { fontFamily: font.bodyBold, fontSize: 12, color: color.inkMuted },
  stepLabel: { fontFamily: font.bodyMedium, fontSize: 11.5, color: color.inkMuted },
  chip: { minHeight: 44, justifyContent: "center", paddingHorizontal: 16, borderRadius: 999, borderWidth: 1.5, borderColor: color.creamMuted, backgroundColor: color.white },
  chipOn: { backgroundColor: color.maroon, borderColor: color.maroon },
  chipText: { fontFamily: font.bodySemibold, fontSize: 14, color: color.ink },
  search: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 52, paddingHorizontal: 14, backgroundColor: color.white, borderWidth: 1, borderColor: color.creamMuted, borderRadius: radius.lg },
  searchInput: { flex: 1, fontFamily: font.body, fontSize: 16, color: color.ink, paddingVertical: 10 },
  school: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 52, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: color.white, borderWidth: 1, borderColor: color.creamMuted, borderRadius: radius.lg },
  schoolOn: { borderColor: color.maroon, borderWidth: 1.5, backgroundColor: color.maroonWash },
  schoolName: { fontFamily: font.body, fontSize: 14.5, color: color.ink },
  review: { gap: 4, padding: 14, backgroundColor: color.white, borderRadius: radius.lg, borderWidth: 1, borderColor: color.creamMuted },
});
