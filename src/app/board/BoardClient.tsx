"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { BoardJoin } from "./actions";
import ClassPanel, { type ChatLine, type Hand } from "./ClassPanel";

/**
 * The smart board's page: type the code, join silent, share the board.
 *
 * The board is the teacher's second screen in their own class. It sends no
 * camera and no microphone, and plays no sound (`startSilent`): the phone on
 * its stand is in the same room, and a board playing the class back into the
 * phone's microphone would echo for every student.
 *
 * Sharing is one big button here, and - where the browser can do it (Chrome
 * and Edge on Windows) - a small always-on-top window with the same button,
 * so the teacher can go to their whiteboard app and still stop or start the
 * share without coming back to this page.
 *
 * Since 7 Dec 2026 that window is the class panel (ClassPanel.tsx): hands up
 * with "Let speak", the chat with a reply box, beside the share button. A
 * teacher filming with a phone on a stand cannot see the phone; the board can
 * see the class for them.
 */

interface JitsiApi {
  dispose(): void;
  addListener(event: string, handler: (...args: unknown[]) => void): void;
  executeCommand(command: string, ...args: unknown[]): void;
  getRoomsInfo(): Promise<{
    rooms?: { isMainRoom?: boolean; participants?: { id: string; displayName?: string; role?: string }[] }[];
  }>;
}

type Joined = Extract<BoardJoin, { ok: true }>;

interface DocumentPiP {
  requestWindow(o: { width: number; height: number }): Promise<Window>;
}

/**
 * The class this board joined, kept until the board's pass runs out.
 *
 * On an Android board the teacher leaves this page for the Jitsi Meet app to
 * share the screen; Android then closes Chrome's tab to save memory, and
 * coming back reloaded the page at "type the code" (7 Dec 2026, the SNL
 * board). Kept on the board itself, so coming back is straight into the class.
 */
const SAVED = "kids-board-join";

function savedJoin(): Joined | null {
  try {
    const j = JSON.parse(localStorage.getItem(SAVED) ?? "null") as Joined | null;
    if (!j?.jwt) return null;
    const body = j.jwt.split(".")[1]?.replace(/-/g, "+").replace(/_/g, "/") ?? "";
    const exp = (JSON.parse(atob(body)) as { exp?: number }).exp ?? 0;
    if (exp * 1000 < Date.now() + 60_000) {
      localStorage.removeItem(SAVED);
      return null;
    }
    return j;
  } catch {
    return null;
  }
}

function forgetJoin() {
  try {
    localStorage.removeItem(SAVED);
  } catch {
    // Storage blocked: nothing was kept.
  }
}

export default function BoardClient({ join }: { join: (code: string) => Promise<BoardJoin> }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [room, setRoom] = useState<Joined | null>(null);
  const [ended, setEnded] = useState(false);

  // After the first render, so the server's page and the board's agree.
  useEffect(() => {
    const t = setTimeout(() => {
      const j = savedJoin();
      if (j) setRoom((now) => now ?? j);
    }, 0);
    return () => clearTimeout(t);
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const r = await join(code);
      if (r.ok) {
        setRoom(r);
        try {
          localStorage.setItem(SAVED, JSON.stringify(r));
        } catch {
          // Storage blocked: the board simply asks for a code again.
        }
      } else setMessage(r.message);
    } catch {
      setMessage("Could not reach kidskolkata.org. Check the board's internet and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (ended) {
    return (
      <Page>
        <h1 className="text-xl font-bold">The board has left the class.</h1>
        <p className="mt-2 text-sm text-white/70">
          To join again, tap Board on the teacher&apos;s phone and type the new code.
        </p>
        <button
          type="button"
          onClick={() => {
            setEnded(false);
            setRoom(null);
            setCode("");
          }}
          className="mt-6 rounded-lg bg-white px-5 py-3 text-base font-semibold text-[#7B1E2B]"
        >
          Type a code
        </button>
      </Page>
    );
  }

  if (room)
    return (
      <BoardRoom
        room={room}
        onEnded={() => {
          forgetJoin();
          setEnded(true);
        }}
      />
    );

  return (
    <Page>
      <p className="text-xs font-semibold tracking-widest text-white/60">KIDS · LIVE CLASS</p>
      <h1 className="mt-1 text-2xl font-bold">Show this board in the class</h1>
      <p className="mt-2 max-w-md text-sm text-white/70">
        On the teacher&apos;s phone, in the class, tap <strong>Board</strong>. Type the code it
        shows.
      </p>
      <form onSubmit={submit} className="mt-6 flex flex-col items-center gap-3">
        <input
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          inputMode="text"
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          maxLength={8}
          placeholder="CODE"
          aria-label="Code from the teacher's phone"
          className="w-64 rounded-lg border border-white/30 bg-white/10 px-4 py-3 text-center font-mono text-3xl font-bold tracking-[0.3em] text-white placeholder:text-white/30"
        />
        <button
          type="submit"
          disabled={busy || code.replace(/\s/g, "").length < 6}
          className="w-64 rounded-lg bg-white px-5 py-3 text-base font-semibold text-[#7B1E2B] disabled:opacity-50"
        >
          {busy ? "Joining…" : "Join the class"}
        </button>
        {message ? <p className="max-w-sm text-sm text-[#ffb4b4]">{message}</p> : null}
      </form>
    </Page>
  );
}

function Page({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-[#2B1A1C] px-6 text-center text-white">
      {children}
    </main>
  );
}

function BoardRoom({ room, onEnded }: { room: Joined; onEnded: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const apiRef = useRef<JitsiApi | null>(null);
  const pipRef = useRef<Window | null>(null);
  const [joined, setJoined] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [failed, setFailed] = useState(false);
  const [floating, setFloating] = useState(false);
  const pipRoot = useRef<Root | null>(null);
  const [hands, setHands] = useState<Hand[]>([]);
  const [chat, setChat] = useState<ChatLine[]>([]);
  const [people, setPeople] = useState(0);
  const [flash, setFlash] = useState(false);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /**
   * Alerts over other apps, for an Android board (see public/board-sw.js).
   * Only sent while this page is NOT on screen: the panel already shows it.
   */
  const alertsRef = useRef<ServiceWorkerRegistration | null>(null);
  const [alerts, setAlerts] = useState<"off" | "on" | "refused">("off");
  const tell = useCallback((tag: string, title: string, body: string) => {
    const reg = alertsRef.current;
    if (!reg || !document.hidden) return;
    void reg
      .showNotification(title, { body, tag, renotify: true, silent: true, icon: "/android-chrome-192x192.png" } as NotificationOptions)
      .catch(() => {});
  }, []);
  const ping = useCallback(() => {
    setFlash(true);
    if (flashTimer.current) clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setFlash(false), 4000);
  }, []);
  // A ref, so a new function from the parent never re-joins the room.
  const endedRef = useRef(onEnded);
  useEffect(() => {
    endedRef.current = onEnded;
  }, [onEnded]);

  // What this browser can do. BoardRoom only ever mounts in the browser
  // (after a code is typed), so reading `window` here is safe.
  const [can] = useState(() => ({
    share: Boolean(navigator.mediaDevices && "getDisplayMedia" in navigator.mediaDevices),
    float: "documentPictureInPicture" in window,
  }));

  useEffect(() => {
    let api: JitsiApi | null = null;
    let cancelled = false;
    let counter: ReturnType<typeof setInterval> | null = null;

    async function start() {
      try {
        await loadScript(`https://${room.domain}/external_api.js`);
      } catch {
        if (!cancelled) setFailed(true);
        return;
      }
      const Ctor = (window as unknown as { JitsiMeetExternalAPI?: new (d: string, o: object) => JitsiApi })
        .JitsiMeetExternalAPI;
      if (cancelled || !box.current || !Ctor) return;

      api = new Ctor(room.domain, {
        roomName: room.room,
        jwt: room.jwt,
        parentNode: box.current,
        width: "100%",
        height: "100%",
        userInfo: { displayName: "Board" },
        configOverwrite: {
          startWithAudioMuted: true,
          startWithVideoMuted: true,
          // Plays no sound at all: the teacher's phone is in the same room.
          startSilent: true,
          prejoinConfig: { enabled: false },
          disableDeepLinking: true,
          disableThirdPartyRequests: true,
          disableInviteFunctions: true,
        },
        interfaceConfigOverwrite: {
          VIDEO_LAYOUT_FIT: "nocrop",
          MOBILE_APP_PROMO: false,
          SHOW_JITSI_WATERMARK: false,
          SHOW_CHROME_EXTENSION_BANNER: false,
          // No camera, no microphone: the board only shows itself.
          TOOLBAR_BUTTONS: ["desktop", "hangup"],
        },
      });
      apiRef.current = api;

      /**
       * The class, as the board sees it. Names come from the room itself
       * (every few seconds) and from joins, so a hand or a message raised
       * by someone who arrived before the board still has a name.
       */
      const names = new Map<string, string>();
      const nameOf = (id: string) => names.get(id) ?? "A student";
      const count = async () => {
        if (cancelled || !api) return;
        try {
          const info = await api.getRoomsInfo();
          const main = info.rooms?.find((r) => r.isMainRoom) ?? info.rooms?.[0];
          const ppl = (main?.participants ?? []).filter(Boolean);
          for (const p of ppl) if (p.id && p.displayName) names.set(p.id, p.displayName);
          if (!cancelled) setPeople(ppl.filter((p) => p.role !== "moderator").length);
        } catch {
          // Not ready, or gone. The next look will do.
        }
      };

      api.addListener("videoConferenceJoined", () => {
        setJoined(true);
        void count();
        counter = setInterval(() => void count(), 10000);
      });
      api.addListener("videoConferenceLeft", () => {
        if (counter) clearInterval(counter);
      });
      api.addListener("participantJoined", (...args) => {
        const e = args[0] as { id?: string; displayName?: string } | undefined;
        if (e?.id && e.displayName) names.set(e.id, e.displayName);
        void count();
      });
      api.addListener("displayNameChange", (...args) => {
        const e = args[0] as { id?: string; displayname?: string } | undefined;
        if (e?.id && e.displayname) names.set(e.id, e.displayname);
      });
      api.addListener("participantLeft", (...args) => {
        const e = args[0] as { id?: string } | undefined;
        if (e?.id) setHands((now) => now.filter((h) => h.id !== e.id));
        void count();
      });
      api.addListener("raiseHandUpdated", (...args) => {
        const e = args[0] as { id?: string; handRaised?: number | boolean } | undefined;
        if (!e?.id) return;
        const id = e.id;
        if (e.handRaised) {
          setHands((now) =>
            now.some((h) => h.id === id) ? now : [...now, { id, name: nameOf(id), mic: false, cam: false }],
          );
          ping();
          tell(`hand-${id}`, `✋ ${nameOf(id)}`, "Wants to speak. Tap to open the board page.");
        } else {
          // Jitsi lowers a hand when its owner unmutes. Someone already let
          // speak stays on the panel until the teacher taps Done.
          setHands((now) => now.filter((h) => h.id !== id || h.mic || h.cam));
        }
      });
      api.addListener("incomingMessage", (...args) => {
        const e = args[0] as { from?: string; nick?: string; message?: string; privateMessage?: boolean } | undefined;
        const text = e?.message?.trim();
        if (!text) return;
        const name = e?.nick || (e?.from ? nameOf(e.from) : "A student");
        setChat((now) => [
          ...now.slice(-99),
          { key: `${Date.now()}-${now.length}`, name: e?.privateMessage ? `${name} (to you)` : name, text, mine: false },
        ]);
        ping();
        tell(`chat-${Date.now()}`, `💬 ${name}`, text);
      });
      api.addListener("screenSharingStatusChanged", (...args) => {
        const on = Boolean((args[0] as { on?: boolean } | undefined)?.on);
        setSharing(on);
      });
      api.addListener("readyToClose", () => endedRef.current());
      api.addListener("videoConferenceLeft", () => endedRef.current());
    }

    void start();
    return () => {
      cancelled = true;
      if (counter) clearInterval(counter);
      apiRef.current = null;
      pipRef.current?.close();
      api?.dispose();
    };
  }, [room, ping, tell]);

  async function turnOnAlerts() {
    try {
      if (!("Notification" in window) || !("serviceWorker" in navigator)) return setAlerts("refused");
      const ok = await Notification.requestPermission();
      if (ok !== "granted") return setAlerts("refused");
      const reg = await navigator.serviceWorker.register("/board-sw.js", { scope: "/board" });
      await navigator.serviceWorker.ready;
      alertsRef.current = reg;
      setAlerts("on");
      await reg.showNotification("KIDS board alerts are on", {
        body: "Hands up and student messages will show here, over any app.",
        tag: "alerts-on",
        silent: true,
      });
    } catch {
      setAlerts("refused");
    }
  }

  const allow = useCallback((id: string, what: "mic" | "cam") => {
    // With moderation on, these ARE the approvals: "ask to unmute" lets the
    // student's microphone on, "approve video" their camera - the same as
    // Jitsi's own "Allow" buttons (checked in the server's bundle). The board
    // is a moderator, so it may. The student still taps their own mic/camera.
    apiRef.current?.executeCommand(what === "mic" ? "askToUnmute" : "approveVideo", id);
    setHands((now) => now.map((h) => (h.id === id ? { ...h, [what]: true } : h)));
  }, []);
  const done = useCallback((id: string) => {
    // Mute them and take the permission back, so the next answer is asked for
    // again rather than an open microphone left on for the rest of the class.
    apiRef.current?.executeCommand("muteRemoteParticipant", id, "audio");
    apiRef.current?.executeCommand("muteRemoteParticipant", id, "video");
    apiRef.current?.executeCommand("rejectParticipant", id);
    apiRef.current?.executeCommand("rejectParticipant", id, "video");
    setHands((now) => now.filter((h) => h.id !== id));
  }, []);
  const send = useCallback((text: string) => {
    apiRef.current?.executeCommand("sendChatMessage", text);
    setChat((now) => [...now.slice(-99), { key: `${Date.now()}-me`, name: "Board", text, mine: true }]);
  }, []);

  // The floating window's copy of the panel: its own root, fed the same state.
  useEffect(() => {
    pipRoot.current?.render(
      <ClassPanel
        hands={hands}
        chat={chat}
        people={people}
        sharing={sharing}
        joined={joined}
        flash={flash}
        onShare={can.share ? toggleShare : undefined}
        onAllow={allow}
        onDone={done}
        onSend={send}
      />,
    );
  });

  function toggleShare() {
    apiRef.current?.executeCommand("toggleShareScreen");
  }

  async function float() {
    const dpip = (window as unknown as { documentPictureInPicture?: DocumentPiP }).documentPictureInPicture;
    if (!dpip) return;
    try {
      const w = await dpip.requestWindow({ width: 340, height: 480 });
      w.document.title = "KIDS class";
      w.document.body.style.cssText = "margin:0;height:100vh;background:#2B1A1C";
      const mount = w.document.createElement("div");
      mount.style.height = "100%";
      w.document.body.appendChild(mount);
      pipRoot.current = createRoot(mount);
      w.addEventListener("pagehide", () => {
        const r = pipRoot.current;
        pipRoot.current = null;
        // Unmounting while React is rendering warns; after this tick it is safe.
        setTimeout(() => r?.unmount(), 0);
        pipRef.current = null;
        setFloating(false);
      });
      pipRef.current = w;
      setFloating(true);
    } catch {
      // Refused or unsupported. The big button on this page still works.
    }
  }

  if (failed) {
    return (
      <Page>
        <h1 className="text-xl font-bold">The class server did not answer.</h1>
        <p className="mt-2 text-sm text-white/70">Check the board&apos;s internet, then reload this page.</p>
      </Page>
    );
  }

  return (
    <main className="flex h-dvh flex-col bg-[#2B1A1C] text-white">
      <header className="flex shrink-0 items-center gap-3 border-b border-white/10 px-5 py-3">
        <span
          className={`h-2.5 w-2.5 shrink-0 rounded-full ${sharing ? "bg-[#ff5a5a]" : joined ? "bg-[#7bd88f]" : "bg-white/40"}`}
          aria-hidden
        />
        <h1 className="min-w-0 truncate text-sm font-bold">Board · {room.title}</h1>
        <span className="ml-auto shrink-0 text-xs text-white/60">
          {!joined ? "Joining…" : sharing ? "Students can see this board" : "In the class, not showing"}
        </span>
      </header>

      {/* The page scrolls INSIDE this box, never the document: on the board
          the content was taller than the screen and centred, so its top was
          cut off with no way up, and pulling down on the page reloaded it
          (7 Dec 2026). `overscroll-contain` stops that pull-to-refresh.
          On a wide board: the steps left, the class panel and room right. */}
      <div className="min-h-0 grow overflow-y-auto overscroll-contain">
      <div className="mx-auto grid max-w-6xl items-start gap-6 p-6 lg:grid-cols-[1fr_400px]">
      <div className="flex flex-col items-center gap-5 text-center">
        {/* Not only when the browser SAYS Android: a smart board's Chrome
            often runs as "desktop site" and hides it (7 Dec 2026), and then
            the teacher was told only that sharing is impossible. */}
        {!can.share ? (
          <>
            <JitsiAppShare room={room} />
            <button
              type="button"
              disabled={!joined || alerts === "on"}
              onClick={turnOnAlerts}
              className="rounded-lg border border-white/30 px-4 py-2 text-sm font-semibold disabled:opacity-60"
            >
              {alerts === "on"
                ? "✓ Alerts on: hands and messages show over your whiteboard"
                : alerts === "refused"
                  ? "Alerts were blocked. Allow notifications for this site in Chrome, then tap again"
                  : "🔔 Show hands and messages over the whiteboard"}
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              disabled={!joined}
              onClick={toggleShare}
              className={`rounded-2xl px-10 py-6 text-2xl font-bold shadow-lg disabled:opacity-40 ${
                sharing ? "bg-[#B22234] text-white" : "bg-white text-[#7B1E2B]"
              }`}
            >
              {sharing ? "■ Stop showing the board" : "▶ Show the board to students"}
            </button>
            <ol className="max-w-xl list-decimal space-y-1 pl-6 text-left text-sm text-white/75">
              <li>
                Tap the button. When the browser asks what to share, choose <strong>Entire screen</strong>,
                then <strong>Share</strong>.
              </li>
              <li>Open your whiteboard app and teach. Students see the board large and you beside it.</li>
              <li>
                {can.float
                  ? "Open the class panel: it floats over your whiteboard app with hands up, the chat, and the Show/Stop button. Drag it to a corner - students see it too."
                  : "To stop, come back to this page, or use the browser's own Stop sharing bar."}
              </li>
            </ol>
            {can.float ? (
              <button
                type="button"
                disabled={!joined || floating}
                onClick={float}
                className="rounded-lg border border-white/30 px-4 py-2 text-sm font-semibold disabled:opacity-40"
              >
                {floating ? "Class panel is open" : "Open the class panel on top of every app"}
              </button>
            ) : null}
          </>
        )}
      </div>

      <div className="flex flex-col items-center gap-4">
      {/* The same panel on this page, for a board where nothing can float. */}
      {joined && !floating ? (
        <div className="h-[26rem] w-full max-w-md shrink-0 overflow-hidden rounded-lg">
          <ClassPanel
            hands={hands}
            chat={chat}
            people={people}
            sharing={sharing}
            joined={joined}
            flash={flash}
            onAllow={allow}
            onDone={done}
            onSend={send}
          />
        </div>
      ) : null}

      {/* The room itself, small: it has to exist for the share to run, and
          the teacher can glance at what the class is seeing. */}
      <div className="relative h-40 w-72 shrink-0 overflow-hidden rounded-lg border border-white/20 [&_iframe]:absolute [&_iframe]:inset-0 [&_iframe]:!h-full [&_iframe]:!w-full [&_iframe]:border-0">
        <div ref={box} className="absolute inset-0" />
      </div>
      </div>
      </div>
      </div>
    </main>
  );
}

/**
 * An Android board: share through the Jitsi Meet app.
 *
 * Chrome on Android cannot share a screen from a web page at all (there is no
 * getDisplayMedia there), and most classroom boards are Android with no PC
 * inside (7 Dec 2026, the teacher's board). The free Jitsi Meet app can: this
 * hands it the same room and the board's own pass, so it joins as "Board",
 * a moderator who may share.
 *
 * This page stays in the class too (silent), because it is what shows the
 * teacher the hands and the chat. Two "Board"s in the participants list is
 * the price; students' screens pin whichever one is sharing.
 *
 * The app plays the class sound. The board's volume must be zero, or the
 * teacher's phone hears it and every student gets an echo.
 */
function JitsiAppShare({ room }: { room: Joined }) {
  const path = `${room.domain}/${encodeURIComponent(room.room)}?jwt=${encodeURIComponent(room.jwt)}`;
  const store = "https://play.google.com/store/apps/details?id=org.jitsi.meet";
  // Chrome's intent link: opens the app if installed, the Play Store if not.
  const intent = `intent://${path}#Intent;scheme=org.jitsi.meet;package=org.jitsi.meet;S.browser_fallback_url=${encodeURIComponent(store)};end`;

  return (
    <>
      <a
        href={intent}
        className="rounded-2xl bg-white px-10 py-6 text-2xl font-bold text-[#7B1E2B] shadow-lg"
      >
        ▶ Show the board, using the Jitsi Meet app
      </a>
      <ol className="max-w-xl list-decimal space-y-1 pl-6 text-left text-sm text-white/80">
        <li>
          <strong>Turn the board&apos;s volume to zero</strong> first, or students hear an echo.
        </li>
        <li>
          Tap the button. The first time, it opens the Play Store: install <strong>Jitsi Meet</strong>,
          come back here and tap again.
        </li>
        <li>
          In Jitsi Meet, turn the <strong>microphone and camera off</strong>, then join.
        </li>
        <li>
          Tap <strong>⋯</strong> → <strong>Start screen sharing</strong> → <strong>Start now</strong>.
        </li>
        <li>
          Tap <strong>🔔 Show hands and messages</strong> below, and allow. Then open your whiteboard
          app and teach: a hand or a message drops down from the top; tap it to come back here and let
          them speak.
        </li>
      </ol>
    </>
  );
}

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${src}"]`);
    if (existing) {
      if (existing.dataset.loaded === "1") return resolve();
      existing.addEventListener("load", () => resolve());
      existing.addEventListener("error", () => reject(new Error("script failed")));
      return;
    }
    const el = document.createElement("script");
    el.src = src;
    el.async = true;
    el.addEventListener("load", () => {
      el.dataset.loaded = "1";
      resolve();
    });
    el.addEventListener("error", () => reject(new Error("script failed")));
    document.head.appendChild(el);
  });
}
