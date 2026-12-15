"use client";

import { useEffect, useRef, useState } from "react";

/**
 * The class itself, embedded.
 *
 * One component for both surfaces — the teacher's console on a laptop and the
 * student's phone — because the difference between them is the token, not the
 * screen. A student's token says `moderator: false` and their controls follow
 * from that; there is no second, meeker copy of this file to keep in step.
 *
 * The script comes from our own server rather than a CDN. That is not a
 * preference: `external_api.js` has to match the Jitsi it talks to, and a
 * mismatched copy fails in ways that look like network trouble.
 */

interface JitsiApi {
  dispose(): void;
  addListener(event: string, handler: (...args: unknown[]) => void): void;
  executeCommand(command: string, ...args: unknown[]): void;
  isModerationOn(mediaType: string): Promise<boolean>;
  getRoomsInfo(): Promise<{ rooms?: { isMainRoom?: boolean; participants?: RoomParticipant[] }[] }>;
}

interface RoomParticipant {
  id: string;
  displayName?: string;
  role?: string;
  videoMuted?: boolean;
}

declare global {
  interface Window {
    JitsiMeetExternalAPI?: new (domain: string, options: Record<string, unknown>) => JitsiApi;
  }
}

export default function JitsiRoom({
  domain,
  room,
  jwt,
  displayName,
  subject,
  moderator,
  onLeave,
  onEndClass,
  record = false,
  teacherNames = [],
}: {
  domain: string;
  room: string;
  jwt: string;
  displayName: string;
  /**
   * The class title, set as the room's subject by the teacher's embed. Left
   * unset, Jitsi shows the room id made "readable" ("Kids 0 B 5 B 2 C 50…"),
   * on every screen and burned into every recording.
   */
  subject?: string;
  moderator: boolean;
  /** Where to send them when the call ends. */
  onLeave?: string;
  /**
   * Ends the CLASS, not the call — the teacher's surface only.
   *
   * These are two different facts and only one of them used to be written
   * down. Jitsi's own "end meeting" empties the room; it knows nothing about
   * admin_classes, so the console went on saying HAPPENING NOW and a student
   * could walk straight back in. The teacher had to leave the room and find a
   * second button on a list to finish what they had already finished.
   */
  onEndClass?: () => Promise<void>;
  /**
   * Teachers only: start the class server's recorder as soon as the teacher is
   * in, so every class is recorded without anybody remembering to. Set only
   * when the server actually has Jibri (KIDS_JITSI_RECORDING), or Jitsi would
   * tell the teacher "recording failed" at the start of every lesson.
   */
  record?: boolean;
  /**
   * The class's teachers, as they join (classTeacherNames). Whichever is in
   * the room is pinned on this screen; see `followTeacher`.
   */
  teacherNames?: string[];
}) {
  const box = useRef<HTMLDivElement>(null);
  const apiRef = useRef<JitsiApi | null>(null);
  const [ending, setEnding] = useState(false);
  const [failed, setFailed] = useState(false);
  /**
   * What the embed is doing, said out loud.
   *
   * A black box is the worst possible failure: it looks identical whether
   * the script was blocked, the effect never ran, or the room is simply
   * slow. On 11 Sep it cost an evening on a phone that turned out never to
   * have made a single request. A child waiting for a class deserves to be
   * told which of those it is, and so does whoever they tell.
   */
  const [stage, setStage] = useState("starting");
  /**
   * Whether the server is actually holding students muted. Null until the
   * answer is known; only ever set on the teacher's side, because only a
   * moderator may ask.
   */
  const [moderated, setModerated] = useState<boolean | null>(null);
  // null: not asked for. "starting" until Jibri answers, then on/off.
  const [recording, setRecording] = useState<null | "starting" | "on" | "off">(null);
  /**
   * Raised hands, on the teacher's strip rather than Jitsi's pop-up.
   *
   * Jitsi's raised-hand notice comes up from the bottom of a phone and lies
   * over the toolbar - mic, hang up, the participants button - for as long
   * as hands stay up (7 Dec 2026, a teacher's phone with 22 in the room). So
   * it is switched off for moderators below, and the names go in the strip
   * above the room, which never covers anything. Tapping it opens the
   * participants list, where "Allow" is.
   */
  const [hands, setHands] = useState<{ id: string; name: string; mic?: boolean; cam?: boolean }[]>([]);
  /**
   * A student's phone held upright while someone shares a screen: the board
   * is a landscape picture in a portrait box, a thin strip in the middle
   * (7 Dec 2026, class "Test"). So the room is turned sideways by itself for
   * as long as a screen is shared, and the child turns the phone to match.
   * Students only; the teacher's page is not touched.
   */
  const stageRef = useRef<HTMLDivElement>(null);
  const [screenOn, setScreenOn] = useState(false);
  const [stageSize, setStageSize] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => {
    const el = stageRef.current;
    if (!el || moderator) return;
    const ro = new ResizeObserver(() => setStageSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [moderator]);
  const turned = !moderator && screenOn && stageSize !== null && stageSize.h > stageSize.w;
  // Joined as a string so the room effect does not restart on a new array.
  const teachersKey = teacherNames.join("\n");

  useEffect(() => {
    let api: JitsiApi | null = null;
    let cancelled = false;

    async function start() {
      setStage(`fetching https://${domain}/external_api.js`);
      try {
        await loadScript(`https://${domain}/external_api.js`);
      } catch {
        if (!cancelled) setFailed(true);
        return;
      }
      if (cancelled) return;
      if (!box.current) return setStage("loaded, but the box was gone");
      if (!window.JitsiMeetExternalAPI) return setStage("loaded, but no JitsiMeetExternalAPI");
      setStage("opening the room");

      api = new window.JitsiMeetExternalAPI(domain, {
        roomName: room,
        jwt,
        parentNode: box.current,
        /**
         * Asked for explicitly. Left out, external_api.js picks its own size
         * for the iframe and Jitsi lays its whole interface out to match —
         * which on a phone meant a toolbar floating in the top third of the
         * screen with black underneath it.
         */
        width: "100%",
        height: "100%",
        userInfo: { displayName },
        configOverwrite: {
          /**
           * Students arrive muted, camera off.
           *
           * Not a courtesy — arithmetic. The teacher's video out to 65 students
           * is about 100 Mbps and 65 GB across a 90-minute class. Sixty-five
           * cameras coming back is roughly ten times that, and it is not a
           * class anyway. Raise a hand, and the teacher unmutes you.
           */
          startWithAudioMuted: !moderator,
          startWithVideoMuted: !moderator,
          /**
           * No pre-join screen: tapping the class in the app IS the intent to
           * join, and a second "Join meeting" button in front of a
           * fourteen-year-old is a step to get stuck on.
           *
           * ⚠️ The option is `prejoinConfig.enabled`. The old flat
           * `prejoinPageEnabled` is gone from current Jitsi and is ignored in
           * silence — the same failure shape as a top-level `moderator` claim.
           * Checked against /etc/jitsi/meet/<host>-config.js on the server
           * (Jitsi 2.0.11146), not from memory.
           */
          prejoinConfig: { enabled: false },
          /**
           * Without this, a phone browser — and the Capacitor WebView the
           * students actually use — tries to hand the class to the Jitsi Meet
           * app, which they have not installed and which would not have their
           * token anyway.
           */
          disableDeepLinking: true,
          disableThirdPartyRequests: true,
          // Nothing here should invite a child to invite somebody else.
          disableInviteFunctions: true,
          /**
           * The teacher's toolbar never hides. Jitsi slides it away after a
           * few seconds, and teachers on phones reported "the options are not
           * showing" (6 Dec 2026). Students keep the default.
           */
          ...(moderator ? { toolbarConfig: { alwaysVisible: true } } : {}),
          /**
           * No strip of thumbnails, on any screen (7 Dec 2026).
           *
           * On an upright phone Jitsi gives half the width to a column of
           * tiles - thirty students with cameras off, initials in circles -
           * and it cannot be swiped away. The class is the teacher and the
           * board; `followTeacher` keeps that on the big picture. The teacher
           * still has the tile-view button to see everybody at once, and the
           * participants list for hands.
           */
          filmstrip: { disabled: true },
          // A student has nothing to gain from a grid of blank tiles.
          ...(moderator ? {} : { disableTileView: true }),
          /**
           * Pop-ups that come up from the bottom and sit on the toolbar.
           * "X joined the meeting" once per child is thirty of them at the
           * start of every class, on every screen. Keys checked against the
           * server's own bundle (Jitsi 2.0.11146, app.bundle v=9644) - a wrong
           * key is ignored in silence. What a student MUST still see stays:
           * "you may unmute", "muted by the moderator".
           */
          disabledNotifications: [
            "notify.connectedOneMember",
            "notify.connectedTwoMembers",
            "notify.connectedThreePlusMembers",
            "notify.leftOneMember",
            "notify.leftTwoMembers",
            "notify.leftThreePlusMembers",
            "notify.moderator",
            // The teacher's raised-hand notice moves to our strip (`hands`).
            ...(moderator ? ["notify.raisedHand"] : []),
          ],
        },
        interfaceConfigOverwrite: {
          /**
           * Show the whole picture, never crop it. Jitsi's default ('both')
           * zooms a video until it fills the box and cuts off the rest: a
           * sideways board on an upright phone lost both its edges, and a
           * teacher's own face filled the screen. The server's
           * interface_config.js says the same since 6 Dec (that copy is what
           * the recorder reads); this keeps it true if a Jitsi upgrade
           * overwrites that file.
           */
          VIDEO_LAYOUT_FIT: "nocrop",
          MOBILE_APP_PROMO: false,
          SHOW_JITSI_WATERMARK: false,
          SHOW_CHROME_EXTENSION_BANNER: false,
          TOOLBAR_BUTTONS: moderator
            ? [
                // toggle-camera: front/back flip on a phone, so a teacher can
                // show a notebook or the board. Jitsi shows it on mobile only.
                "microphone", "camera", "toggle-camera", "desktop", "chat", "raisehand",
                "participants-pane", "tileview", "settings", "mute-everyone",
                "mute-video-everyone", "security", "hangup",
              ]
            : ["microphone", "camera", "chat", "raisehand", "hangup"],
        },
      });

      apiRef.current = api;
      setStage("");

      /**
       * Every class runs in moderated mode, switched on by the teacher's own
       * embed the moment they arrive.
       *
       * What this buys: a student cannot put their own microphone or camera on.
       * The SERVER refuses it — they raise a hand, the teacher approves them in
       * the participants pane, and only then does their microphone work.
       *
       * Be exact about the limit, because it is the sort of thing that gets
       * promised and then discovered in front of sixty-five children: nobody in
       * Jitsi can switch ON someone else's microphone, moderator or not. It is
       * a deliberate rule of the client and there is no setting for it. The
       * teacher grants permission; the child still presses the button. So the
       * microphone and camera buttons stay in the student's toolbar — they are
       * what a newly-approved child presses to answer — and moderation is what
       * makes them inert until then. Removing the buttons would look stricter
       * and would actually be weaker: it enforces nothing on anyone who reaches
       * the room another way, and it would leave an approved student with no
       * way to speak.
       *
       * Done here rather than left to the teacher to remember. A rule that has
       * to be switched on before each lesson is a rule that is off for the
       * first ten minutes of some lesson in November.
       */
      if (moderator) {
        api.addListener("videoConferenceJoined", () => {
          api?.executeCommand("toggleModeration", true, "audio");
          api?.executeCommand("toggleModeration", true, "video");
          if (subject) api?.executeCommand("subject", subject);

          /**
           * Then ASK whether it took, and put the answer on the teacher's own
           * screen.
           *
           * `toggle-moderation` returns nothing and fails silently: the handler
           * in the served bundle begins `if (!isModerator(state)) return`, and
           * beyond that it dispatches into a feature that does nothing at all
           * unless Prosody's `av_moderation` module is loaded. Every one of
           * those failures looks exactly like success from here.
           *
           * This project has now been caught three times by an absence read as
           * a result — the token modules that were named but never loaded, a
           * CSS rule that matched nothing, an install whose seds quietly did
           * not run. So the teacher is told, in a line above their own video,
           * whether students are actually held. A wrong answer on screen is
           * worth more than a right one nobody can see.
           *
           * Queried once the conference is up, and refreshed from the
           * conference's own event thereafter.
           */
          void api
            ?.isModerationOn("audio")
            .then((on) => setModerated(on))
            .catch(() => setModerated(false));
        });

        if (record) {
          /**
           * Jitsi tells a joining client about a recording already running, so
           * the start waits a few seconds for that first. Without the wait, a
           * teacher whose connection dropped and came back would ask for a
           * second recording on top of the first and be shown an error.
           */
          let seenOn = false;
          setRecording("starting");
          api.addListener("recordingStatusChanged", (...args) => {
            const e = args[0] as { on?: boolean; mode?: string } | undefined;
            if (e?.mode && e.mode !== "file") return;
            if (e?.on) seenOn = true;
            setRecording(e?.on ? "on" : "off");
          });
          /**
           * There is ONE recorder. When classes run back to back, the next
           * teacher joins while it is still finishing the last class, the
           * start is refused ("all recorders busy") and Jitsi never asks
           * again: 8 Dec Maths was lost exactly so. Keep asking every 45 s
           * until the recording has been seen running once, for up to half
           * an hour. Once seen, never again: a teacher who stops it on
           * purpose stays stopped.
           */
          let tries = 0;
          const ask = () => {
            if (seenOn || cancelled || tries >= 40) return;
            tries += 1;
            api?.executeCommand("startRecording", { mode: "file" });
            setTimeout(ask, 45_000);
          };
          let asking = false;
          api.addListener("videoConferenceJoined", () => {
            if (asking) return; // a rejoin must not start a second chain
            asking = true;
            setTimeout(ask, 4000);
          });
        }

        api.addListener("moderationStatusChanged", (...args) => {
          const e = args[0] as { mediaType?: string; enabled?: boolean } | undefined;
          if (e?.mediaType === "audio") setModerated(Boolean(e.enabled));
        });
      }

      followTeacher(api, teachersKey ? teachersKey.split("\n") : [], () => cancelled, (on) => {
        if (!cancelled) setScreenOn(on);
      });

      if (moderator) {
        const names = new Map<string, string>();
        const nameOf = (id: string) => names.get(id) ?? "A student";
        api.addListener("participantJoined", (...args) => {
          const e = args[0] as { id?: string; displayName?: string } | undefined;
          if (e?.id) names.set(e.id, e.displayName || "A student");
        });
        api.addListener("displayNameChange", (...args) => {
          const e = args[0] as { id?: string; displayname?: string } | undefined;
          if (e?.id && e.displayname) names.set(e.id, e.displayname);
        });
        api.addListener("raiseHandUpdated", (...args) => {
          const e = args[0] as { id?: string; handRaised?: number | boolean } | undefined;
          if (!e?.id) return;
          const id = e.id;
          setHands((now) =>
            e.handRaised
              ? now.some((h) => h.id === id) ? now : [...now, { id, name: nameOf(id) }]
              : now.filter((h) => h.id !== id),
          );
        });
        api.addListener("participantLeft", (...args) => {
          const e = args[0] as { id?: string } | undefined;
          if (e?.id) setHands((now) => now.filter((h) => h.id !== e.id));
        });
      }

      if (onLeave) {
        api.addListener("readyToClose", () => {
          window.location.href = onLeave;
        });
      }
    }

    void start();

    return () => {
      cancelled = true;
      apiRef.current = null;
      // Without this the call keeps running behind a navigation — the
      // microphone stays live and the child has no idea. The daily loop's
      // player learned the same lesson about tearing down on the way out.
      api?.dispose();
    };
  }, [domain, room, jwt, displayName, subject, moderator, onLeave, record, teachersKey]);

  if (failed) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
        <p className="text-sm font-semibold">The class could not be reached.</p>
        <p className="text-xs opacity-70">
          The server at {domain} did not answer. Check your connection and try again — if it keeps
          happening, tell the office.
        </p>
      </div>
    );
  }

  return (
    /* ⚠️ THIS COMPONENT FILLS ITS PARENT ABSOLUTELY. Whatever renders it must
       carry `position: relative` and a real height of its own.

       Not `h-full`, which is `height: 100%`, which resolves against the
       PARENT'S height - and the parent on both surfaces is a flex item whose
       height CSS does not consider definite. It resolves to auto, the wrapper
       collapses to zero, and with the iframe pinned to `inset-0` inside it the
       class becomes zero by zero: Jitsi running perfectly, audio flowing, and
       nothing at all on screen. class.css already carries this same warning one
       level up about `.app-shell`; it is the same trap twice.

       The iframe itself is created by external_api.js, which sizes it. Left
       alone it came out a few hundred pixels tall, so Jitsi laid its whole
       interface out for that - a toolbar floating in the top third of a phone
       with black underneath. Pinned here rather than in either surface's
       stylesheet: the teacher console styles its box with Tailwind and has no
       CSS file of its own, so a rule in the student's would fix one screen and
       not the other.

       `&_iframe` is a DESCENDANT selector. `&>iframe`, which was here first,
       matched nothing at all - the iframe is created inside the ref'd box and
       so is this element's grandchild. A selector that silently matches nothing
       looks exactly like one that is wrong about what it does. */
    <div className="absolute inset-0 flex flex-col [&_iframe]:absolute [&_iframe]:inset-0 [&_iframe]:!h-full [&_iframe]:!w-full [&_iframe]:border-0">
      {/* The teacher's own strip: what is true, and the one thing finishing a
          lesson means. Ours, not Jitsi's, because Jitsi's hangup cannot tell
          "I am leaving" from "we are finished" and must not be made to guess
          on a teacher's behalf.

          A ROW ABOVE the room, never laid over it. Until 6 Dec 2026 it sat on
          top of the iframe: on an upright phone its first sentence wrapped to
          six lines, and it covered the self-view tile (where the pin button
          is), Jitsi's top bar and the participants panel's close button -
          a teacher reaching to pin a tile was tapping "End the class". One
          line now, short words on a phone, the long ones from `sm` up. */}
      {moderator && (moderated !== null || onEndClass || recording !== null || hands.length > 0) ? (
        <div
          className={`flex shrink-0 items-center gap-3 whitespace-nowrap px-3 py-1 text-[11px] ${
            moderated === false ? "bg-[#6b3f3f] text-white" : "bg-[#1c1c1c] text-white/75"
          }`}
        >
          <span className={`min-w-0 truncate ${moderated === false ? "font-semibold" : ""}`}>
            {moderated === null ? null : moderated ? (
              <>
                <span className="sm:hidden">Students muted ✓</span>
                <span className="hidden sm:inline">Students are held muted until you allow them.</span>
              </>
            ) : (
              <>
                <span className="sm:hidden">⚠ Students can unmute</span>
                <span className="hidden sm:inline">
                  ⚠ Students can unmute themselves — the server is not holding them.
                </span>
              </>
            )}
          </span>
          {/* Each hand with its own Allow buttons, right here. In Jitsi a
              raised hand on a tile cannot be clicked; allowing is three taps
              deep in the participants list, and teachers did not find it
              (7 Dec 2026). The same approvals Jitsi's own Allow sends. */}
          {hands.slice(0, 3).map((h) => (
            <span
              key={h.id}
              className="flex min-w-0 shrink items-center gap-1 rounded bg-[#C9A227] py-0.5 pl-1.5 pr-0.5 font-semibold text-[#1c1c1c]"
            >
              <span className="min-w-0 truncate">✋ {h.name}</span>
              {/* Never greyed out after one press (16 Dec 2026 complaint: "the
                  unmute button is not working"). Allow is only a permission -
                  nobody in Jitsi can switch another person's mic on - and the
                  child must still tap Unmute. When that tap fails (the app's
                  mic, a missed prompt), the hand stays up and the teacher's
                  only move is to send it again, which a disabled "✓" took
                  away. A child whose mic does come on has their hand lowered
                  by Jitsi, and leaves this strip by themselves. */}
              <button
                type="button"
                onClick={() => {
                  apiRef.current?.executeCommand("askToUnmute", h.id);
                  setHands((now) => now.map((x) => (x.id === h.id ? { ...x, mic: true } : x)));
                }}
                className={`shrink-0 rounded px-1.5 text-white ${h.mic ? "bg-[#1f5f3a]" : "bg-[#7B1E2B]"}`}
                title={
                  h.mic
                    ? "Allowed. They now tap Unmute on their own phone. Press to send it again."
                    : "Let them unmute. They still tap Unmute themselves."
                }
              >
                {h.mic ? "🎤 Again" : "🎤 Allow"}
              </button>
              <button
                type="button"
                onClick={() => {
                  apiRef.current?.executeCommand("approveVideo", h.id);
                  setHands((now) => now.map((x) => (x.id === h.id ? { ...x, cam: true } : x)));
                }}
                className={`shrink-0 rounded px-1.5 text-white ${h.cam ? "bg-[#1f5f3a]" : "bg-[#7B1E2B]"}`}
                title={
                  h.cam
                    ? "Allowed. They now turn their own camera on. Press to send it again."
                    : "Let them turn the camera on"
                }
              >
                {h.cam ? "📷 Again" : "📷"}
              </button>
            </span>
          ))}
          {hands.length > 3 ? (
            <button
              type="button"
              onClick={() => apiRef.current?.executeCommand("toggleParticipantsPane", true)}
              className="shrink-0 rounded bg-[#C9A227] px-1.5 py-0.5 font-semibold text-[#1c1c1c]"
            >
              +{hands.length - 3} more
            </button>
          ) : null}
          {recording !== null ? (
            <span
              className={`ml-auto shrink-0 ${recording === "off" ? "rounded bg-[#6b3f3f] px-1.5 font-semibold text-white" : ""}`}
            >
              {recording === "on" ? (
                <>
                  <span className="sm:hidden">● Recording</span>
                  <span className="hidden sm:inline">● Recording — it goes to Drive when the class ends</span>
                </>
              ) : recording === "starting" ? (
                "Starting recording…"
              ) : (
                "⚠ Not recording"
              )}
            </span>
          ) : null}
          {onEndClass ? (
            <button
              type="button"
              disabled={ending}
              onClick={async () => {
                if (!window.confirm("End the class for everybody?")) return;
                setEnding(true);
                /**
                 * Order matters. Empty the room FIRST, while we still have a
                 * conference to give the order to — a student already inside
                 * keeps their call alive whatever the database says, because
                 * the room is Jitsi's and the class is ours. Then write down
                 * that the class is over, which is what shuts the door behind
                 * them.
                 */
                try {
                  // Stopped explicitly, so the recording ends where the lesson
                  // did rather than whenever the recorder notices it is alone.
                  if (record) apiRef.current?.executeCommand("stopRecording", "file");
                  apiRef.current?.executeCommand("endConference");
                } catch {
                  // Not supported, or the conference is already gone. The
                  // class still has to be ended; that is the half that counts.
                }
                try {
                  await onEndClass();
                } finally {
                  if (onLeave) window.location.href = onLeave;
                }
              }}
              className={`${recording === null ? "ml-auto " : ""}shrink-0 rounded border border-[#8a6f66] px-2 py-0.5 font-semibold text-white disabled:opacity-50`}
            >
              {ending ? "Ending…" : "End the class"}
            </button>
          ) : null}
        </div>
      ) : null}
      {/* The room takes whatever height is left. `relative` + `min-h-0`: the
          iframe is pinned absolutely inside it, and a flex child without
          min-h-0 will not shrink below its content. */}
      <div ref={stageRef} className="relative min-h-0 grow overflow-hidden">
        <div
          ref={box}
          className="absolute inset-0"
          style={
            turned && stageSize
              ? {
                  inset: "auto",
                  width: stageSize.h,
                  height: stageSize.w,
                  left: (stageSize.w - stageSize.h) / 2,
                  top: (stageSize.h - stageSize.w) / 2,
                  transform: "rotate(90deg)",
                }
              : undefined
          }
        />
        {stage ? (
          <p className="pointer-events-none absolute inset-x-0 top-1/2 px-4 text-center text-xs text-white/70">
            {stage}
          </p>
        ) : null}
      </div>
    </div>
  );
}

/**
 * Keep the teacher on the big picture, on every screen in the room.
 *
 * Until 7 Dec 2026 a phone showed whoever Jitsi chose, beside a column of
 * blank tiles, and only someone who knew to tap a tile's pin got the teacher;
 * students never did. Now, every few seconds and whenever someone comes or
 * goes, the room is read and the right person pinned:
 *
 *   1. A shared screen - the smart board (BoardClient), or a teacher's
 *      laptop showing slides. The writing is the lesson. Pinned as the
 *      SCREEN ("desktop"): pinning the board's own id would show its camera,
 *      which is off. Never your own share - that is a hall of mirrors.
 *   2. One of the class's teachers, by name - camera on preferred. On the
 *      teacher's own screen that is themselves, which is the view of their
 *      board they need.
 *   3. Failing both, another moderator with a camera on.
 *
 * A pin is only sent when the answer CHANGES, so someone who taps another tile
 * keeps it until a teacher or the board arrives or leaves. Nothing is pinned
 * while the teacher has tile view on: pinning would throw them out of it.
 *
 * Tile view is switched OFF on joining. Left to itself, Jitsi turns tile view
 * on by its own rule once three people are in a room and nobody is pinned,
 * and that looked exactly like the teacher choosing it, so nothing was ever
 * pinned on the teacher's page (7 Dec 2026, three in "Test"). Off explicitly,
 * Jitsi's own rule never applies; tile view after that is the teacher's tap.
 */
function followTeacher(
  api: JitsiApi,
  teachers: string[],
  gone: () => boolean,
  onScreen?: (on: boolean) => void,
): void {
  const norm = (s: string | undefined) => (s ?? "").trim().toLowerCase();
  const wanted = new Set(teachers.map(norm));
  let pinned: string | null = null;
  let tiles = false;
  let me: string | null = null;
  // Who is sharing a screen right now, from Jitsi's own event.
  let sharing: string[] = [];
  const soon = () => setTimeout(() => void look(), 1500);
  let timer: ReturnType<typeof setInterval> | null = null;

  const look = async () => {
    if (gone()) {
      if (timer) clearInterval(timer);
      return;
    }
    if (tiles) return;
    let people: RoomParticipant[] = [];
    try {
      const info = await api.getRoomsInfo();
      const main = info.rooms?.find((r) => r.isMainRoom) ?? info.rooms?.[0];
      people = (main?.participants ?? []).filter(Boolean);
    } catch {
      return;
    }
    const here = new Set(people.map((p) => p.id));
    const screens = sharing.filter((id) => id !== me && here.has(id));
    // The board's share before a teacher's, if both are up.
    const board = people.find((p) => norm(p.displayName) === "board" && screens.includes(p.id));
    const screen = board?.id ?? screens[0];
    onScreen?.(Boolean(screen));
    if (screen) {
      const key = `${screen}:desktop`;
      if (key === pinned || gone()) return;
      pinned = key;
      api.executeCommand("pinParticipant", screen, "desktop");
      return;
    }

    const camOn = (p: RoomParticipant) => p.videoMuted !== true;
    const teacher = people.filter((p) => wanted.has(norm(p.displayName)));
    const target =
      teacher.find(camOn) ??
      teacher[0] ??
      people.find((p) => p.id !== me && p.role === "moderator" && p.videoMuted === false);
    if (!target || target.id === pinned || gone()) return;
    pinned = target.id;
    api.executeCommand("pinParticipant", target.id);
  };

  api.addListener("contentSharingParticipantsChanged", (...args) => {
    const e = args[0] as { data?: unknown } | undefined;
    sharing = Array.isArray(e?.data) ? (e.data as unknown[]).map(String) : [];
    soon();
  });

  api.addListener("tileViewChanged", (...args) => {
    const e = args[0] as { enabled?: boolean } | undefined;
    tiles = Boolean(e?.enabled);
    // Back out of tile view: put the teacher back, even if unchanged.
    if (!tiles) {
      pinned = null;
      void look();
    }
  });
  api.addListener("videoConferenceJoined", (...args) => {
    const e = args[0] as { id?: string } | undefined;
    me = e?.id ?? null;
    api.executeCommand("setTileView", false);
    soon();
    timer = setInterval(() => void look(), 5000);
  });
  api.addListener("participantJoined", soon);
  api.addListener("participantLeft", soon);
  api.addListener("displayNameChange", soon);
}

/** Load a script once, and resolve on the copy already loading if there is one. */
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
