import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, BackHandler, Image, Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { Briefcase, Check, CreditCard, Keyboard, Phone, Play, RefreshCw, User, Users, X } from "lucide-react-native";
import Stage from "./Stage";
import { Big, Choices, ClassPicker, DigitPad, DobPicker, LangGrid, NameBox, PasswordOne, PasswordPair, Scanner, SchoolPicker, type School } from "./parts";
import { useVoice } from "./voice";
import { WORD, say, type Lang } from "./words";
import type { Mood } from "./Bird";
import { api, useKeepAlive } from "@/lib/api";
import { deviceId, useSession } from "@/lib/session";
import { useDoorWatch } from "@/lib/door";
import { step } from "@/lib/doorlog";
import { readJson, writeJson } from "@/lib/store";
import { langChosen, setLang, translate, useLang } from "@/lib/lang";
import { color, font } from "@/theme";
import { face } from "./script";
import { isNotFound, localRefusal } from "./refusals";

/**
 * KIDS EDU UDAAN — the guided way in (Dec 2026).
 *
 * Umar's ruling (7 Dec): a student is NEVER asked whether they are registered
 * or new. They are asked only what a weak reader can answer — their language,
 * who is holding the phone, whether the KIDS card is in their hand, and, with
 * no card, their name, birthday and school — and the server decides the rest
 * with the checks the old screens already use:
 *
 *   card  → /door/claim-check → ok: birthday, mobile, own password, claim
 *                             → claimed: welcome back, password
 *                             → no date of birth on file: the office calls
 *   name  → /door/find-id     → one or several: "is this you?" → as above
 *                             → none, twice: they are new → class → register
 *   staff → name, class to follow, mobile → register as Other
 *
 * Every scene is a film, a short line, a voice, and two or three big choices.
 * The old screens stay one tap away from "I'm stuck".
 */

type Way = { label: string; to: "claim" | "reset" | "ask" | "signin" | "find" };
type Found = { uid: string; class: string; school_name: string; centre_name: string; next: Way };
type Purpose = "claim" | "register" | "staff" | "ask";

type Data = {
  who: "student" | "parent" | "staff" | null;
  uid: string;
  dob: { day: string; month: string; year: string } | null;
  name: string;
  school: School | null;
  cls: string;
  stream: string;
  phone: string;
  found: Found[];
  chosen: Found | null;
  misses: number;
  purpose: Purpose;
};

const EMPTY: Data = {
  who: null,
  uid: "",
  dob: null,
  name: "",
  school: null,
  cls: "",
  stream: "",
  phone: "",
  found: [],
  chosen: null,
  misses: 0,
  purpose: "claim",
};

/**
 * Away from the app this long and the guide starts again at the welcome
 * (Umar, 16 Dec 2026: a child who comes back hours later must not land
 * half-way through someone's answers). Shorter trips — a permission pop-up,
 * a look at WhatsApp for the card number — keep their place.
 */
const RESET_AFTER_MS = 30_000;
/** The Start button speaks every language: nobody has chosen one yet. */
const START: { lang: Lang; text: string }[] = [
  { lang: "bn", text: "শুরু করো" },
  { lang: "hi", text: "शुरू करें" },
  { lang: "ur", text: "شروع کریں" },
]
const MUTE_KEY = "udaan.muted";

export default function Guide() {
  const { signIn, adopt, endedBecause } = useSession();
  const { door, application, opening, again } = useDoorWatch();
  // The app's one language (src/lib/lang.ts): chosen here, kept for the whole app.
  const lang = useLang();
  // Every opening starts at the welcome, whether or not a language is saved.
  const [current, setScene] = useState<string>("open");
  const [history, setHistory] = useState<string[]>([]);
  const [data, setData] = useState<Data>(EMPTY);
  const [muted, setMuted] = useState<boolean>(readJson<boolean>(MUTE_KEY) ?? false);
  const [busy, setBusy] = useState(false);
  const [sub, setSub] = useState<string | undefined>(undefined);
  const [schools, setSchools] = useState<School[] | null>(null);
  const [schoolsFailed, setSchoolsFailed] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [pwFails, setPwFails] = useState(0);
  // The name a search just missed, shown back big on "Check your name"
  // (19 Dec 2026). Null when the miss came from a card number instead.
  const [missedName, setMissedName] = useState<string | null>(null);
  // A form already with the office, or a request waiting: say so, whatever
  // scene the child was on. (An approval signs the phone in by itself.)
  const waiting = door?.state === "waiting" || application?.status === "pending";
  // An approval for this phone: the door watch is signing it in. Say so, with
  // the new User ID, for the second it takes (the old Register screen did).
  const approving = opening || door?.state === "ready";
  const scene = approving ? "approved" : waiting && !["pending", "sent", "staffsent", "help"].includes(current) ? "pending" : current;
  const retry = useRef<() => void>(() => {});
  const L = (w: Record<Lang, string>) => say(w, lang);

  const go = useCallback((next: string, opts: { sub?: string; replace?: boolean } = {}) => {
    setSub(opts.sub);
    setScene((now) => {
      if (!opts.replace && now !== next) setHistory((h) => [...h, now]);
      return next;
    });
  }, []);

  const back = useCallback(() => {
    setSub(undefined);
    setHistory((h) => {
      const prev = h[h.length - 1];
      if (prev) setScene(prev);
      return h.slice(0, -1);
    });
  }, []);

  useEffect(() => step(`guide.${scene}`, lang), [scene, lang]);

  // A child spends minutes on films and voices between two calls, and the
  // mobile network drops the idle connection without a word (2 Nov 2026).
  // The old door screens keep it open; so must the guide (16 Dec 2026: the
  // school list never reached the server and the picker stayed empty).
  useKeepAlive();

  // Back after a while away: start again from the welcome, answers cleared.
  // Not on "You're in!" — the account is made and its sign-in is waiting there.
  const sceneNow = useRef(current);
  sceneNow.current = current;
  const busyNow = useRef(false);
  busyNow.current = busy;
  useEffect(() => {
    let leftAt: number | null = null;
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "background") leftAt = Date.now();
      else if (s === "active" && leftAt != null) {
        const away = Date.now() - leftAt;
        leftAt = null;
        // Not mid-request either: its answer would land on the welcome.
        if (away < RESET_AFTER_MS || busyNow.current || ["open", "celebrate", "deciding"].includes(sceneNow.current)) return;
        step("guide.reset", String(Math.round(away / 1000)));
        setData(EMPTY);
        setHistory([]);
        setSub(undefined);
        setPwFails(0);
        setScene("open");
      }
    });
    return () => sub.remove();
  }, []);

  // The phone's back button walks back through the scenes.
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (history.length && !["deciding", "celebrate", "pending", "sent", "staffsent", "approved"].includes(scene)) {
        back();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [history, scene, back]);

  const voice = useVoice(lang, scene, muted);

  const offline = (again: () => void) => {
    retry.current = again;
    go("err-net");
  };

  const set = (patch: Partial<Data>) => setData((d) => ({ ...d, ...patch }));

  /* ---------------- card → the server decides ---------------- */

  async function afterUid(uid: string) {
    set({ uid });
    go("deciding");
    try {
      const r = await api<{ state: "unknown" | "claimed" | "no_dob" | "ok" }>("/door/claim-check", { method: "POST", body: { uid }, retry: true });
      step("guide.claim-check", r.state);
      if (r.state === "ok") {
        set({ uid, purpose: "claim" });
        go("cardbirthday", { replace: true });
      } else if (r.state === "claimed") go("welcomeback", { replace: true });
      else if (r.state === "no_dob") {
        set({ uid, purpose: "ask" });
        go("help", { replace: true });
      } else {
        retry.current = () => go("card", { replace: true });
        setMissedName(null);
        go("err-notfound", { replace: true, sub: groupUid(uid) });
      }
    } catch {
      offline(() => afterUid(uid));
    }
  }

  async function claim(password: string) {
    setBusy(true);
    try {
      const r = await api<{ ok: true; token: string } | { ok: false; field: string; message: string; next?: Way }>("/door/claim", {
        method: "POST",
        body: { uid: data.uid, ...data.dob, guardianPhone: data.phone, password, deviceId: await deviceId() },
      });
      step("guide.claim", r.ok ? "ok" : r.field);
      if (r.ok) {
        setToken(r.token);
        go("celebrate", { replace: true });
      } else if (r.next?.to === "ask") {
        set({ purpose: "ask" });
        go("help", { sub: localRefusal(r.message, lang) });
      } else if (r.field === "phone") go("mobile", { sub: localRefusal(r.message, lang) });
      else if (r.field === "password") go("password", { replace: true, sub: localRefusal(r.message, lang) });
      else go("cardbirthday", { sub: localRefusal(r.message, lang) });
    } catch {
      offline(() => claim(password));
    }
    setBusy(false);
  }

  async function enter(password: string) {
    setBusy(true);
    try {
      const r = await signIn(data.uid, password);
      step("guide.signin", r.ok ? "ok" : r.field);
      if (!r.ok) {
        if (r.next?.to === "claim") {
          set({ purpose: "claim" });
          go("cardbirthday", { sub: localRefusal(r.message, lang) });
        } else if (r.next) {
          set({ purpose: "ask" });
          go("help", { sub: localRefusal(r.message, lang) });
        } else {
          setPwFails((n) => n + 1);
          retry.current = () => go("welcomeback", { replace: true });
          go("err-pass");
        }
      }
      // Signed in: the layout swaps the door for the app by itself.
    } catch {
      offline(() => enter(password));
    }
    setBusy(false);
  }

  /* ---------------- no card → find by name, birthday, school ---------------- */

  async function find(d: Data) {
    if (!d.school || !d.dob) return;
    go("deciding");
    try {
      const r = await api<{ ok: true; found: Found[] } | { ok: false; field: string; message: string }>("/door/find-id", {
        method: "POST",
        body: { name: d.name, ...d.dob, school: `${d.school.centre_code}|${d.school.school_code}`, deviceId: await deviceId() },
        retry: true,
      });
      step("guide.find", r.ok ? `found_${Math.min(r.found.length, 9)}` : r.field);
      // Nobody found comes back as a refusal, not an empty list (16 Dec 2026:
      // treated as "stuck", it sent every new student to the office in a loop
      // and none could ever register here).
      if (!r.ok && isNotFound(r.message)) missed(d);
      else if (!r.ok) {
        set({ purpose: "ask" });
        go("help", { replace: true, sub: localRefusal(r.message, lang) });
      } else if (r.found.length === 0) missed(d);
      else if (r.found.length === 1) {
        set({ found: r.found, chosen: r.found[0] });
        go("isyou", { replace: true, sub: describe(d.name, r.found[0]) });
      } else {
        set({ found: r.found });
        go("whichone", { replace: true });
      }
    } catch {
      offline(() => find(d));
    }
  }

  /** Not found: once is probably spelling, so look again; twice, they are new. */
  function missed(d: Data) {
    const misses = d.misses + 1;
    set({ misses, chosen: null });
    if (misses >= 2) {
      set({ misses, purpose: "register" });
      go("class", { replace: true });
    } else {
      // The first miss is usually spelling (19 Dec 2026: "We couldn't find
      // you yet" + Try again read as a dead end, though the second miss
      // already leads to registration). Show the name they typed, big, and
      // ask them to check it. The voice already says "check your name once more".
      retry.current = () => go("findname", { replace: true });
      setMissedName(d.name.trim());
      go("err-notfound", { replace: true });
    }
  }

  function chose(f: Found) {
    set({ uid: f.uid, chosen: f });
    if (f.next.to === "signin") go("welcomeback");
    else if (f.next.to === "claim") {
      set({ uid: f.uid, purpose: "claim" });
      go("mobile");
    } else {
      set({ uid: f.uid, purpose: "ask" });
      go("help");
    }
  }

  /* ---------------- new: register ---------------- */

  async function register(d: Data) {
    setBusy(true);
    const staff = d.who === "staff";
    try {
      const body = staff
        ? { name: d.name, class: "OTHER", viewAs: d.cls, stream: d.stream, guardianPhone: d.phone, deviceId: await deviceId() }
        : {
            name: d.name,
            ...d.dob,
            class: d.cls,
            stream: d.stream,
            school: d.school ? `${d.school.centre_code}|${d.school.school_code}` : "",
            guardianPhone: d.phone,
            deviceId: await deviceId(),
          };
      const r = await api<{ ok: boolean; field?: string; message?: string; next?: Way; uid?: string }>("/door/register", { method: "POST", body, retry: true });
      step("guide.register", r.ok ? "ok" : `${r.field ?? "refused"}${r.next ? `:${r.next.to}` : ""}`);
      if (r.ok) {
        go(staff ? "staffsent" : "sent", { replace: true });
        again();
      } else if (r.next && r.uid) {
        // Already on the register after all: the server knows who it is.
        chose({ uid: r.uid, class: d.cls, school_name: d.school?.school_name ?? "", centre_name: "", next: r.next });
      } else if (r.field === "phone") go(staff ? "staffmobile" : "mobile", { sub: localRefusal(r.message, lang) });
      else if (r.field === "school") go("school", { sub: localRefusal(r.message, lang) });
      else {
        set({ purpose: "ask" });
        go("help", { sub: localRefusal(r.message, lang) });
      }
    } catch {
      offline(() => register(d));
    }
    setBusy(false);
  }

  /* ---------------- I'm stuck ---------------- */

  async function callMe(d: Data) {
    setBusy(true);
    try {
      const r = await api<{ ok: boolean; message?: string }>("/door/ask", {
        method: "POST",
        body: { uid: d.uid, name: d.name, father: "", guardianPhone: d.phone, ...(d.dob ?? {}), deviceId: await deviceId() },
      });
      step("guide.help", r.ok ? "ask_ok" : "refused");
      if (r.ok) {
        go("staffsent", { replace: true });
        again();
      } else go("help", { replace: true, sub: localRefusal(r.message, lang) });
    } catch {
      offline(() => callMe(d));
    }
    setBusy(false);
  }

  /* ---------------- the scenes ---------------- */

  const stuck = () => go("help");
  // What the old door screens told a child, and the welcome must too (the
  // old screens' own words).
  const tr = (en: string, vars?: Record<string, string>) => translate(en, lang, vars);
  const notice: { title: string; text: string } | null =
    endedBecause === "moved"
      ? { title: tr("Your account is on another phone"), text: tr("Signing in here moves it back. Not you? Change your password after.") }
      : endedBecause === "deleted"
        ? { title: tr("Your app account is deleted"), text: tr("Your exam record stays with KIDS. To use the app again, claim your account afresh.") }
        : application?.status === "rejected"
          ? { title: tr("The office did not approve this registration"), text: application.reason ? tr("They wrote: “{reason}”", { reason: application.reason }) : tr("Check the details and send it again.") }
          : door?.state === "refused"
            ? { title: tr("The office did not approve your request"), text: door.reason ? tr("They wrote: “{reason}”", { reason: door.reason }) : tr("Ask again, or tap I'm stuck.") }
            : null;
  const mood: Mood = scene === "deciding" ? "circle" : scene.startsWith("err-") ? "wait" : ["celebrate", "sent", "staffsent", "approved"].includes(scene) ? "happy" : "rest";
  const canBack = history.length > 0 && !["deciding", "celebrate", "pending", "sent", "staffsent", "approved"].includes(scene);
  const common = {
    scene,
    lang,
    mood,
    sub,
    muted,
    hasVoice: voice.hasVoice,
    onReplay: voice.replay,
    onMute: () => {
      writeJson(MUTE_KEY, !muted);
      setMuted(!muted);
    },
    onBack: canBack ? back : undefined,
    onStuck: ["help", "open", "lang", "celebrate", "approved"].includes(scene) ? undefined : stuck,
  };

  switch (scene) {
    case "open":
      return (
        <Stage {...common} line="">
          <View style={styles.welcome}>
            <Image source={require("@/assets/images/icon-full-1024.png")} style={styles.welcomeIcon} />
            <Text style={styles.welcomeName}>KIDS EDU UDAAN</Text>
            <Text style={styles.welcomeOrg}>Kabitirtha Institute of Development & Studies, Kolkata</Text>
          </View>
          {notice ? (
            <View style={styles.notice}>
              <Text style={styles.noticeTitle}>{notice.title}</Text>
              <Text style={styles.noticeText}>{notice.text}</Text>
            </View>
          ) : null}
          <Pressable
            onPress={() => go(langChosen() ? "who" : "lang")}
            style={({ pressed }) => [styles.start, pressed && { opacity: 0.85 }]}
            accessibilityRole="button"
            accessibilityLabel="Start"
          >
            <View style={styles.startRow}>
              <Play size={24} color={color.white} fill={color.white} />
              <Text style={styles.startEn}>Start</Text>
            </View>
            <View style={styles.startRow}>
              {START.map((x) => (
                <Text key={x.lang} style={[styles.startOther, face(x.text, 16, "600")]}>
                  {x.text}
                </Text>
              ))}
            </View>
          </Pressable>
        </Stage>
      );

    case "lang":
      return (
        <Stage {...common}>
          <LangGrid
            onPick={(l) => {
              setLang(l);
              go("who");
            }}
          />
        </Stage>
      );

    case "who":
      return (
        <Stage {...common} onBack={() => go("lang")}>
          <Choices
            items={[
              { key: "student", label: L(WORD.student), icon: User },
              { key: "parent", label: L(WORD.parent), icon: Users },
              { key: "staff", label: L(WORD.staff), icon: Briefcase },
            ]}
            onPick={(k) => {
              set({ ...EMPTY, who: k as Data["who"] });
              go(k === "staff" ? "staffname" : "card");
            }}
          />
        </Stage>
      );

    case "card":
      return (
        <Stage {...common}>
          <Choices
            items={[
              { key: "yes", label: L(WORD.yes), icon: CreditCard },
              { key: "no", label: L(WORD.no), icon: X, tone: "soft" },
            ]}
            onPick={(k) => go(k === "yes" ? "scan" : "findname")}
          />
        </Stage>
      );

    case "scan":
      return (
        <Stage {...common}>
          <View style={{ gap: 18 }}>
            <Scanner
              onUid={(uid) => {
                step("guide.scan", "ok");
                afterUid(uid);
              }}
              onDenied={() => {
                retry.current = () => go("scan", { replace: true });
                go("err-camera", { replace: true });
              }}
              onWrong={() => {
                retry.current = () => go("scan", { replace: true });
                go("err-card", { replace: true });
              }}
            />
            <Choices items={[{ key: "type", label: L(WORD.type), icon: Keyboard, tone: "soft" }]} onPick={() => go("typeid")} />
          </View>
        </Stage>
      );

    case "typeid":
      return (
        <Stage {...common}>
          <DigitPad length={9} groups={[3, 3, 3]} value={data.uid} onChange={(v) => set({ uid: v })} onDone={() => afterUid(data.uid)} doneLabel={L(WORD.next)} />
        </Stage>
      );

    case "findname":
    case "staffname":
      return (
        <Stage {...common}>
          <NameBox
            value={data.name}
            onChange={(v) => set({ name: v })}
            placeholder={L(WORD.typeName)}
            hint={L(WORD.latinOnly)}
            doneLabel={L(WORD.next)}
            onDone={() => {
              if (scene === "staffname") go("staffclass");
              // Looking again after a miss: the birthday and school are still known.
              else if (data.dob && data.school) find(data);
              else go("finddob");
            }}
          />
        </Stage>
      );

    case "finddob":
    case "cardbirthday":
      return (
        <Stage {...common}>
          <DobPicker
            lang={lang}
            onDone={(dob) => {
              set({ dob });
              // Sent back here by a wrong birthday: the mobile is already
              // typed, so straight on to the password.
              if (scene === "cardbirthday") go(data.phone.length === 10 ? "password" : "mobile");
              else {
                if (!schools) loadSchools();
                go("school");
              }
            }}
          />
        </Stage>
      );

    case "school":
      return (
        <Stage {...common}>
          <SchoolPicker
            lang={lang}
            schools={schools}
            failed={schoolsFailed}
            onRetry={loadSchools}
            onPick={(s) => {
              const d = { ...data, school: s };
              set({ school: s });
              if (d.purpose === "register") go("mobile");
              else find(d);
            }}
            onMissing={stuck}
          />
        </Stage>
      );

    case "deciding":
      return <Stage {...common} />;

    case "isyou":
      return (
        <Stage {...common}>
          <Choices
            items={[
              { key: "yes", label: L(WORD.yes), icon: Check },
              { key: "no", label: L(WORD.no), icon: X, tone: "soft" },
            ]}
            onPick={(k) => (k === "yes" && data.chosen ? chose(data.chosen) : missed(data))}
          />
        </Stage>
      );

    case "whichone":
      return (
        <Stage {...common}>
          <View style={{ gap: 10 }}>
            {data.found.slice(0, 4).map((f) => (
              <Pressable key={f.uid} onPress={() => chose(f)} style={({ pressed }) => [styles.found, pressed && { transform: [{ scale: 0.97 }] }]} accessibilityRole="button">
                <Text style={styles.foundName}>{f.school_name}</Text>
                <Text style={styles.foundLine}>Class {f.class} · ••• ••{f.uid.slice(5)}</Text>
              </Pressable>
            ))}
            <Choices items={[{ key: "none", label: L(WORD.no), icon: X, tone: "soft" }]} onPick={() => missed(data)} />
          </View>
        </Stage>
      );

    case "mobile":
    case "staffmobile":
      return (
        <Stage {...common}>
          <DigitPad
            length={10}
            groups={[5, 5]}
            value={data.phone}
            onChange={(v) => set({ phone: v })}
            busy={busy}
            doneLabel={L(WORD.next)}
            onDone={() => {
              if (scene === "staffmobile") register(data);
              else if (data.purpose === "claim") go("password");
              else if (data.purpose === "register") register(data);
              else callMe(data);
            }}
          />
        </Stage>
      );

    case "password":
      return (
        <Stage {...common}>
          <PasswordPair lang={lang} uid={data.uid} busy={busy} onDone={claim} />
        </Stage>
      );

    case "celebrate":
      return (
        <Stage {...common}>
          <View style={{ flex: 1 }} />
          <Big label={L(WORD.open)} onPress={() => token && adopt(token, false)} />
        </Stage>
      );

    case "welcomeback":
      return (
        <Stage {...common} sub={sub ?? groupUid(data.uid)}>
          <PasswordOne
            lang={lang}
            busy={busy}
            onDone={enter}
            onForgot={() => {
              set({ purpose: "ask" });
              go("help");
            }}
          />
          {pwFails >= 2 ? <Text style={[styles.hint, face(L(WORD.forgot), 15, "600")]}>{L(WORD.forgot)} → {L(WORD.stuck)}</Text> : null}
        </Stage>
      );

    case "class":
      return (
        <Stage {...common}>
          <ClassPicker
            onDone={(cls, stream) => {
              set({ cls, stream });
              // The name, birthday and school came with the search.
              if (data.school) go("mobile");
              else {
                if (!schools) loadSchools();
                go("school");
              }
            }}
          />
        </Stage>
      );

    case "staffclass":
      return (
        <Stage {...common}>
          <ClassPicker
            onDone={(cls, stream) => {
              set({ cls, stream });
              go("staffmobile");
            }}
          />
        </Stage>
      );

    case "sent":
    case "staffsent":
      return (
        <Stage {...common} onFilmEnd={() => {}}>
          <View style={{ flex: 1 }} />
          <Choices items={[{ key: "ok", label: L(WORD.ok), icon: Check }]} onPick={() => go("pending", { replace: true })} />
        </Stage>
      );

    case "pending":
      return (
        <Stage {...common} sub={application ? `${application.name} · ${application.class === "OTHER" ? L(WORD.other) : `Class ${application.class}`}` : undefined}>
          <View style={{ flex: 1 }} />
          <Choices
            items={[{ key: "ok", label: L(WORD.ok), icon: Check }]}
            onPick={() => {
              again();
              // Nothing with the office after all (a send that never landed):
              // back to the start rather than a screen with no way out.
              if (!waiting) {
                setHistory([]);
                go("open", { replace: true });
              }
            }}
          />
        </Stage>
      );

    case "help":
      return (
        <Stage {...common}>
          <View style={{ gap: 14 }}>
            <Choices
              items={[
                { key: "call", label: L(WORD.call), icon: Phone },
                { key: "back", label: L(WORD.goback), icon: RefreshCw, tone: "soft" },
              ]}
              onPick={(k) => {
                if (k === "back") return history.length ? back() : go("who", { replace: true });
                // The office calls about an account it can see: with no User ID
                // yet, find the child by name first (the search ends here again).
                set({ purpose: "ask" });
                if (!data.uid) go(data.who === "staff" ? "staffname" : "findname");
                else go("mobile");
              }}
            />
            <Pressable onPress={() => router.push("/sign-in")} style={styles.old} accessibilityRole="link">
              <Text style={[styles.oldText, face(L(WORD.oldScreens), 14, "400")]}>{L(WORD.oldScreens)}</Text>
            </Pressable>
          </View>
        </Stage>
      );

    case "approved":
      return <Stage {...common} sub={application?.uid ? groupUid(application.uid) : undefined} />;

    case "err-notfound":
      // A card number nobody has: the number is the sub line, one Try again.
      if (!missedName)
        return (
          <Stage {...common}>
            <View style={{ flex: 1 }} />
            <Choices items={[{ key: "retry", label: L(WORD.retry), icon: RefreshCw }]} onPick={() => retry.current()} />
          </Stage>
        );
      return (
        <Stage {...common} line={L(WORD.checkName)}>
          <View style={styles.nameCard}>
            <Text style={styles.nameText} numberOfLines={2} adjustsFontSizeToFit>
              {missedName}
            </Text>
          </View>
          <View style={{ flex: 1 }} />
          <Choices items={[{ key: "fix", label: L(WORD.fixName), icon: Keyboard }]} onPick={() => retry.current()} />
        </Stage>
      );

    case "err-camera":
    case "err-card":
      // A camera that is off, or a card it cannot read: typing the number
      // must stay one tap away, or the child loops back here.
      return (
        <Stage {...common}>
          <View style={{ flex: 1 }} />
          <Choices
            items={[
              { key: "retry", label: L(WORD.retry), icon: RefreshCw },
              { key: "type", label: L(WORD.type), icon: Keyboard, tone: "soft" },
            ]}
            onPick={(k) => (k === "type" ? go("typeid", { replace: true }) : retry.current())}
          />
        </Stage>
      );

    default:
      // The error scenes: the film shows the fix, one big Try again.
      return (
        <Stage {...common}>
          <View style={{ flex: 1 }} />
          <Choices items={[{ key: "retry", label: L(WORD.retry), icon: RefreshCw }]} onPick={() => retry.current()} />
        </Stage>
      );
  }

  function loadSchools() {
    // A failure leaves the list unloaded (null), never empty: an empty list
    // looked like "no such school" and was never fetched again.
    setSchoolsFailed(false);
    api<{ schools: School[] }>("/door/schools")
      .then((r) => setSchools(r.schools))
      .catch(() => setSchoolsFailed(true));
  }
}

const groupUid = (u: string) => u.replace(/(\d{3})(?=\d)/g, "$1 ");

function describe(name: string, f: Found): string {
  return `${name.toUpperCase()}\n${f.school_name} · Class ${f.class}`;
}

const styles = StyleSheet.create({
  nameCard: { marginTop: 12, paddingVertical: 18, paddingHorizontal: 20, borderRadius: 18, backgroundColor: "rgba(255,255,255,0.94)" },
  nameText: { fontFamily: font.bodyBold, fontSize: 32, lineHeight: 40, color: color.ink, textAlign: "center", letterSpacing: 1 },
  welcome: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10 },
  welcomeIcon: { width: 104, height: 104, borderRadius: 26 },
  welcomeName: { fontFamily: font.bodyBold, fontSize: 30, color: color.white, letterSpacing: 1, marginTop: 6, textAlign: "center" },
  notice: { backgroundColor: "rgba(253,251,247,0.95)", borderRadius: 16, padding: 14, marginBottom: 12, gap: 4 },
  noticeTitle: { fontFamily: font.bodyBold, fontSize: 16, color: color.maroon },
  noticeText: { fontFamily: font.body, fontSize: 14, color: color.ink },
  welcomeOrg: { fontFamily: font.bodySemibold, fontSize: 15, color: color.white, opacity: 0.9, textAlign: "center", paddingHorizontal: 10 },
  start: { backgroundColor: color.maroon, borderRadius: 22, paddingVertical: 16, paddingHorizontal: 20, alignItems: "center", gap: 6, marginBottom: 8 },
  startRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  startEn: { fontFamily: font.bodyBold, fontSize: 24, color: color.white },
  startOther: { color: color.white },
  found: { padding: 14, borderRadius: 16, backgroundColor: "rgba(253,251,247,0.96)" },
  foundName: { fontFamily: font.bodyBold, fontSize: 17, color: color.ink },
  foundLine: { fontFamily: font.bodySemibold, fontSize: 15, color: color.maroon, marginTop: 4 },
  hint: { marginTop: 10, textAlign: "center", color: color.white, fontFamily: font.bodySemibold, fontSize: 15 },
  old: { alignSelf: "center", padding: 8 },
  oldText: { color: "rgba(255,255,255,0.85)", fontFamily: font.body, fontSize: 14, textDecorationLine: "underline" },
});
