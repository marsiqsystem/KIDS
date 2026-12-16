import { useEffect, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import { CalendarX, Hourglass, Unlink, Users, Wrench, X } from "lucide-react-native";
import { Btn, Card, Head, Loading, Offline, Screen, s as kit } from "@/components/kit";
import { useScreen } from "@/hooks/useScreen";
import { color, font, radius } from "@/theme";
import { allowRotation, lockUpright } from "@/lib/orientation";
import { dateLocale, useT } from "@/lib/lang";

/**
 * A class — the website's /app/class/[id], decided on the server by the same
 * canStudentJoin (GET /api/m/v1/class/[id]).
 *
 * The live room is the WEBSITE's room: the same Jitsi external API, the same
 * settings JitsiRoom.tsx gives a student, run inside this app's own WebView
 * with the phone's camera and microphone granted to it (ruled 9 Oct 2026 —
 * over the Jitsi native SDK, which would have brought 26 native packages and
 * version clashes with this app). The token is minted on the server for this
 * child and this room and is handed straight to the room; it is never in an
 * address that could be forwarded.
 */
type ClassModel =
  | { state: "refused"; why: "not-found" | "cancelled" | "not-started" | "not-in-batch" }
  | { state: "recorded"; title: string; subject: string | null; startsAt: string; parts: { id: string; url: string }[] }
  | { state: "unconfigured"; title: string }
  | { state: "live"; title: string; subject: string | null; domain: string; room: string; jwt: string; name: string; teachers?: string[] };

export default function ClassScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  // Fetched on focus like any screen: a token is good for the session, and a
  // fresh one on returning is what the website's page does too.
  const { data, failed, refresh, refreshing } = useScreen<ClassModel>(`/class/${encodeURIComponent(id)}`);
  const t = useT();

  if (!data) return failed ? <Offline show /> : <Loading />;

  if (data.state === "live") return <LiveRoom m={data} />;
  if (data.state === "recorded") return <Recorded m={data} />;
  if (data.state === "unconfigured") {
    return (
      <Waiting title={data.title} icon={<Wrench size={22} color={color.maroon} />}>
        {t("This is ours to fix, not yours. Tell your teacher.")}
      </Waiting>
    );
  }

  const said = {
    "not-found": { head: t("This class is gone"), body: t("Your classes are always on your day. Go through Home."), icon: <Unlink size={22} color={color.maroon} /> },
    cancelled: { head: t("This class was cancelled"), body: t("Nothing is expected of you for it."), icon: <CalendarX size={22} color={color.maroon} /> },
    "not-started": { head: t("Not started yet"), body: t("The room opens when your teacher opens it. Keep waiting."), icon: <Hourglass size={22} color={color.maroon} /> },
    "not-in-batch": { head: t("This class is not yours"), body: t("It belongs to another batch. You have not done anything wrong."), icon: <Users size={22} color={color.maroon} /> },
  }[data.why];

  return (
    <Waiting title={said.head} icon={said.icon} onRefresh={data.why === "not-started" ? refresh : undefined} refreshing={refreshing}>
      {said.body}
    </Waiting>
  );
}

/**
 * JSON for inside a <script> tag. JSON.stringify leaves "<" alone, so a name
 * typed at registration as "</script><script>..." would close the tag and run
 * as code in the room page. Escaped, it stays a string.
 */
const scriptJson = (v: unknown) =>
  JSON.stringify(v)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");

/** The room page the WebView runs: the website's student settings, verbatim. */
function roomHtml(m: Extract<ClassModel, { state: "live" }>, t: (en: string) => string): string {
  const options = {
    roomName: m.room,
    jwt: m.jwt,
    width: "100%",
    height: "100%",
    userInfo: { displayName: m.name },
    configOverwrite: {
      // Students arrive muted, camera off — arithmetic, not courtesy: 65
      // cameras coming back is ten times the teacher's video going out.
      startWithAudioMuted: true,
      startWithVideoMuted: true,
      prejoinConfig: { enabled: false },
      disableDeepLinking: true,
      disableThirdPartyRequests: true,
      disableInviteFunctions: true,
      // 7 Dec 2026, as JitsiRoom.tsx: no column of blank student tiles taking
      // half an upright phone (it could not be swiped away), no grid, and no
      // "X joined the meeting" pop-ups lying on the toolbar. The ones a child
      // must see ("you may unmute") stay.
      filmstrip: { disabled: true },
      disableTileView: true,
      disabledNotifications: [
        "notify.connectedOneMember",
        "notify.connectedTwoMembers",
        "notify.connectedThreePlusMembers",
        "notify.leftOneMember",
        "notify.leftTwoMembers",
        "notify.leftThreePlusMembers",
        "notify.moderator",
      ],
    },
    interfaceConfigOverwrite: {
      // Whole picture, never cropped: a sideways board on an upright phone
      // kept only its middle under Jitsi's default 'both' (6 Dec 2026).
      VIDEO_LAYOUT_FIT: "nocrop",
      MOBILE_APP_PROMO: false,
      SHOW_JITSI_WATERMARK: false,
      SHOW_CHROME_EXTENSION_BANNER: false,
      TOOLBAR_BUTTONS: ["microphone", "camera", "chat", "raisehand", "hangup"],
    },
  };
  // The page says what it is doing, so a black box is never the failure: a
  // child waiting for a class deserves to be told which step stopped.
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<style>html,body{margin:0;height:100%;background:#000;color:#ccc;font:13px sans-serif}#box,#box iframe{position:absolute;inset:0;width:100%;height:100%;border:0}#say{position:absolute;top:50%;left:0;right:0;text-align:center}#box.turn{inset:auto;top:50%;left:50%;width:100vh;height:100vw;transform:translate(-50%,-50%) rotate(90deg)}</style></head>
<body><div id="box"></div><p id="say">${t("Opening the class…").replace(/</g, "")}</p>
<script>
var say=function(t){document.getElementById('say').textContent=t};
var post=function(o){window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(JSON.stringify(o))};
var s=document.createElement('script');s.src=${scriptJson(`https://${m.domain}/external_api.js`)};
s.onerror=function(){say('');post({type:'unreachable'})};
s.onload=function(){
  if(!window.JitsiMeetExternalAPI){say(${scriptJson(t("Loaded, but the class could not start."))});return}
  var o=${scriptJson(options)};o.parentNode=document.getElementById('box');
  var api=new JitsiMeetExternalAPI(${scriptJson(m.domain)},o);say('');
  api.addListener('readyToClose',function(){post({type:'left'})});
  follow(api,${scriptJson(m.teachers ?? [])});
};
// Keep the teacher on the big picture: followTeacher in the website's
// JitsiRoom.tsx, the same rules - a shared screen (the smart board) first, as
// the screen; else a teacher by name, camera on preferred; else a moderator
// with a camera on. A pin is sent only when the answer changes.
function follow(api,teachers){
  var norm=function(x){return String(x||'').trim().toLowerCase()};
  var want=teachers.map(norm),pinned=null,me=null,sharing=[],shared=false;
  // A shared screen on an upright phone is a thin strip: turn the room
  // sideways while one is up (7 Dec 2026). Not if the phone is already sideways.
  var turn=function(){var b=document.getElementById('box');if(b)b.className=(shared&&window.innerHeight>window.innerWidth)?'turn':''};
  window.addEventListener('resize',turn);
  var look=function(){
    api.getRoomsInfo().then(function(info){
      var rooms=(info&&info.rooms)||[],main=rooms.filter(function(r){return r.isMainRoom})[0]||rooms[0];
      var ppl=((main&&main.participants)||[]).filter(Boolean),ids=ppl.map(function(p){return p.id});
      var scr=sharing.filter(function(id){return id!==me&&ids.indexOf(id)>=0});
      var board=ppl.filter(function(p){return norm(p.displayName)==='board'&&scr.indexOf(p.id)>=0})[0];
      var screen=board?board.id:scr[0];
      shared=!!screen;turn();
      if(screen){if(pinned!==screen+':desktop'){pinned=screen+':desktop';api.executeCommand('pinParticipant',screen,'desktop')}return}
      var t=ppl.filter(function(p){return want.indexOf(norm(p.displayName))>=0});
      var target=t.filter(function(p){return p.videoMuted!==true})[0]||t[0]||ppl.filter(function(p){return p.id!==me&&p.role==='moderator'&&p.videoMuted===false})[0];
      if(target&&target.id!==pinned){pinned=target.id;api.executeCommand('pinParticipant',target.id)}
    }).catch(function(){});
  };
  var soon=function(){setTimeout(look,1500)};
  api.addListener('contentSharingParticipantsChanged',function(e){sharing=(e&&Array.isArray(e.data))?e.data.map(String):[];soon()});
  api.addListener('videoConferenceJoined',function(e){me=(e&&e.id)||null;api.executeCommand('setTileView',false);soon();setInterval(look,5000)});
  api.addListener('participantJoined',soon);
  api.addListener('participantLeft',soon);
  api.addListener('displayNameChange',soon);
}
document.head.appendChild(s);
</script></body></html>`;
}

function LiveRoom({ m }: { m: Extract<ClassModel, { state: "live" }> }) {
  const insets = useSafeAreaInsets();
  const t = useT();
  // Sideways, every line of height belongs to the board: the note goes, and
  // the notch (now at a side) is padded instead of the top.
  const { width, height } = useWindowDimensions();
  const sideways = width > height;
  const [unreachable, setUnreachable] = useState(false);
  // Fixed at the first token. The screen refetches when it comes back into
  // view, and a fresh token must not reload a class the child is sitting in.
  const [html] = useState(() => roomHtml(m, t));
  const base = `https://${m.domain}/`;

  // Sideways shows the board bigger. Only here, and upright again on leaving.
  useEffect(() => {
    allowRotation();
    return () => lockUpright();
  }, []);

  const onMessage = (e: WebViewMessageEvent) => {
    try {
      const msg = JSON.parse(e.nativeEvent.data) as { type?: string };
      if (msg.type === "left") router.back();
      if (msg.type === "unreachable") setUnreachable(true);
    } catch {
      // Not ours.
    }
  };

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: "#000",
        paddingTop: insets.top,
        paddingLeft: insets.left,
        paddingRight: insets.right,
        paddingBottom: sideways ? insets.bottom : 0,
      }}
    >
      <View style={s.bar}>
        <View style={s.dot} />
        <Text style={s.title} numberOfLines={1}>
          {m.title}
        </Text>
        {m.subject ? <Text style={s.sub}>{m.subject}</Text> : null}
        <Pressable onPress={() => router.back()} style={s.close} accessibilityLabel={t("Leave the class")} hitSlop={6}>
          <X size={22} color={color.cream} />
        </Pressable>
      </View>
      {unreachable ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 8 }}>
          <Text style={[kit.h, { color: color.cream, textAlign: "center" }]}>{t("The class could not be reached.")}</Text>
          <Text style={[kit.line, { color: "#BBB", textAlign: "center" }]}>
            {t("The server at {domain} did not answer. Check your connection and try again — if it keeps happening, tell the office.", { domain: m.domain })}
          </Text>
        </View>
      ) : (
        <WebView
          source={{ html, baseUrl: base }}
          style={{ flex: 1, backgroundColor: "#000" }}
          originWhitelist={["https://*"]}
          javaScriptEnabled
          domStorageEnabled
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
          mediaCapturePermissionGrantType="grant"
          onMessage={onMessage}
          // The class page itself never navigates away; the room loads inside
          // its own frame. A tapped link to anywhere else goes nowhere.
          onShouldStartLoadWithRequest={(req) => req.isTopFrame === false || req.url === base || req.url === "about:blank"}
          setSupportMultipleWindows={false}
        />
      )}
      {sideways ? null : (
        <Text style={[s.note, { paddingBottom: insets.bottom + 8 }]}>{t("You join muted. Raise your hand; when your teacher allows it, tap your own mic.")}</Text>
      )}
    </View>
  );
}

/**
 * A finished class: its recording, played by Google's own player straight from
 * the KIDS Drive (ruled 2 Oct). A recorder that restarted leaves two parts;
 * both, in order. Nothing yet usually means the upload is still running.
 */
function Recorded({ m }: { m: Extract<ClassModel, { state: "recorded" }> }) {
  const t = useT();
  const when = new Intl.DateTimeFormat(dateLocale(), { timeZone: "Asia/Kolkata", weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" }).format(new Date(m.startsAt));
  return (
    <View style={{ flex: 1, backgroundColor: color.cream }}>
      <Head title={m.title} />
      <Screen>
        <Text style={kit.line}>
          {m.subject ? `${m.subject} · ` : ""}
          {when}
        </Text>
        {m.parts.length === 0 ? (
          <Card tone="dashed">
            <Text style={kit.line}>{t("No recording yet. A class reaches here within an hour or so of finishing — come back later.")}</Text>
          </Card>
        ) : (
          m.parts.map((p, i) => (
            <View key={p.id} style={{ gap: 6 }}>
              {m.parts.length > 1 ? <Text style={kit.label}>{t("Part {n}", { n: i + 1 })}</Text> : null}
              <View style={s.player}>
                <WebView
                  source={{ uri: p.url }}
                  style={{ flex: 1, backgroundColor: "#000" }}
                  allowsFullscreenVideo
                  allowsInlineMediaPlayback
                  // Drive's player only; "open in Drive" and the like go nowhere.
                  onShouldStartLoadWithRequest={(req) => req.isTopFrame === false || req.url.startsWith("https://drive.google.com/file/") || req.url.startsWith("https://accounts.google.com/")}
                  setSupportMultipleWindows={false}
                />
              </View>
            </View>
          ))
        )}
        {m.parts.length > 0 ? <Text style={kit.line}>{t("If it says the video is still being processed, Google is preparing it. Try again in a little while.")}</Text> : null}
      </Screen>
    </View>
  );
}

function Waiting({ title, icon, children, onRefresh, refreshing }: { title: string; icon: ReactNode; children: ReactNode; onRefresh?: () => void; refreshing?: boolean }) {
  const t = useT();
  return (
    <View style={{ flex: 1, backgroundColor: color.cream }}>
      <Head title={t("Class")} />
      <Screen onRefresh={onRefresh} refreshing={refreshing}>
        <View style={{ alignItems: "center", gap: 10, paddingTop: 30 }}>
          <View style={s.waitIcon}>{icon}</View>
          <Text style={[kit.cardTitle, { textAlign: "center" }]}>{title}</Text>
          <Text style={[kit.line, { textAlign: "center", fontSize: 14 }]}>{children}</Text>
          {onRefresh ? <Text style={kit.meta}>{t("Pull down to check again.")}</Text> : null}
        </View>
        <Btn label={t("Back to your day")} onPress={() => router.dismissTo("/")} />
      </Screen>
    </View>
  );
}

const s = StyleSheet.create({
  bar: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, paddingVertical: 8 },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: color.gold },
  title: { flexShrink: 1, fontFamily: font.bodySemibold, fontSize: 15, color: color.cream },
  sub: { fontFamily: font.body, fontSize: 12, color: "#BBB" },
  close: { marginLeft: "auto", width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  note: { fontFamily: font.body, fontSize: 12, color: "#BBB", textAlign: "center", paddingHorizontal: 16, paddingTop: 8 },
  player: { aspectRatio: 16 / 9, borderRadius: radius.lg, overflow: "hidden", backgroundColor: "#000" },
  waitIcon: { width: 56, height: 56, borderRadius: 28, backgroundColor: color.maroonWash, alignItems: "center", justifyContent: "center" },
});
