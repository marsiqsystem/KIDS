"use client";

import { useState } from "react";

/**
 * What the students are doing, for a teacher standing at the board.
 *
 * Asked for 7 Dec 2026: a teacher filming with the back camera of a phone on
 * a stand cannot see that phone, so a raised hand or a question in the chat
 * went unanswered. The board is already in the class (as "Board", a
 * moderator), so it hears everything the phone does and can act on it.
 *
 * Rendered twice from the same state: on the board page itself, and inside
 * the always-on-top floating window (Document Picture-in-Picture) that sits
 * over the whiteboard app. It is its own React root in that window, because
 * events in another document never reach this page's root. So everything it
 * needs is in its props and its own <style>: the floating window has no
 * Tailwind.
 *
 * ⚠ The board shares its ENTIRE screen, so the floating panel is in what
 * students see. Nothing here is private (chat and hands are visible to the
 * class anyway), but it covers some of the board: keep it in a corner.
 */

export interface Hand {
  id: string;
  name: string;
  /** The server lets their microphone on. */
  mic: boolean;
  /** The server lets their camera on. */
  cam: boolean;
}

export interface ChatLine {
  key: string;
  name: string;
  text: string;
  mine: boolean;
}

export default function ClassPanel({
  hands,
  chat,
  people,
  sharing,
  joined,
  flash,
  onShare,
  onAllow,
  onDone,
  onSend,
}: {
  hands: Hand[];
  chat: ChatLine[];
  people: number;
  sharing: boolean;
  joined: boolean;
  /** Something new arrived: the panel lights up for a few seconds. */
  flash: boolean;
  onShare?: () => void;
  onAllow: (id: string, what: "mic" | "cam") => void;
  onDone: (id: string) => void;
  onSend: (text: string) => void;
}) {
  const [text, setText] = useState("");
  const waiting = hands.filter((h) => !h.mic && !h.cam);
  const speaking = hands.filter((h) => h.mic || h.cam);
  const last = chat.slice(-30);

  return (
    <div className={`kp${flash ? " kp--flash" : ""}`}>
      <style>{CSS}</style>
      <div className="kp-head">
        <span className={`kp-dot${sharing ? " kp-dot--on" : ""}`} />
        <span className="kp-title">
          Class · {people} {people === 1 ? "student" : "students"}
        </span>
        {onShare ? (
          <button type="button" className={`kp-share${sharing ? " kp-share--on" : ""}`} onClick={onShare} disabled={!joined}>
            {sharing ? "■ Stop" : "▶ Show board"}
          </button>
        ) : null}
      </div>

      <div className="kp-sec">
        <div className="kp-label">✋ Hands up {waiting.length ? `(${waiting.length})` : ""}</div>
        {waiting.length === 0 && speaking.length === 0 ? <div className="kp-none">No hands up.</div> : null}
        {waiting.map((h) => (
          <div key={h.id} className="kp-row kp-row--hand">
            <span className="kp-name">{h.name}</span>
            <button type="button" className="kp-btn kp-btn--go" onClick={() => onAllow(h.id, "mic")} title="Let them unmute">
              🎤 Mic
            </button>
            <button type="button" className="kp-btn kp-btn--go" onClick={() => onAllow(h.id, "cam")} title="Let them turn the camera on">
              📷 Camera
            </button>
          </div>
        ))}
        {speaking.map((h) => (
          <div key={h.id} className="kp-row kp-row--live">
            <span className="kp-name">
              {h.mic ? "🎤" : ""}
              {h.cam ? "📷" : ""} {h.name}
            </span>
            {!h.mic ? (
              <button type="button" className="kp-btn kp-btn--go" onClick={() => onAllow(h.id, "mic")}>
                + Mic
              </button>
            ) : null}
            {!h.cam ? (
              <button type="button" className="kp-btn kp-btn--go" onClick={() => onAllow(h.id, "cam")}>
                + Camera
              </button>
            ) : null}
            <button type="button" className="kp-btn" onClick={() => onDone(h.id)} title="Mute them and take the permission back">
              Done
            </button>
          </div>
        ))}
      </div>

      <div className="kp-sec kp-sec--chat">
        <div className="kp-label">💬 Chat</div>
        <div className="kp-chat">
          {last.length === 0 ? <div className="kp-none">No messages yet.</div> : null}
          {last.map((m) => (
            <div key={m.key} className={`kp-msg${m.mine ? " kp-msg--mine" : ""}`}>
              <b>{m.mine ? "You" : m.name}:</b> {m.text}
            </div>
          ))}
        </div>
        <form
          className="kp-send"
          onSubmit={(e) => {
            e.preventDefault();
            const t = text.trim();
            if (!t) return;
            onSend(t);
            setText("");
          }}
        >
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Reply to the class…" maxLength={500} />
          <button type="submit" className="kp-btn kp-btn--go" disabled={!text.trim() || !joined}>
            Send
          </button>
        </form>
      </div>
    </div>
  );
}

/* Plain CSS, because the floating window is a bare document. Large text and
   large targets: it is read from a step back and tapped with a finger. */
const CSS = `
.kp{box-sizing:border-box;display:flex;flex-direction:column;gap:8px;height:100%;padding:10px;background:#2B1A1C;color:#fff;font:15px/1.35 system-ui,sans-serif;text-align:left;transition:box-shadow .3s}
.kp *{box-sizing:border-box}
.kp--flash{box-shadow:inset 0 0 0 4px #C9A227}
.kp-head{display:flex;align-items:center;gap:8px}
.kp-dot{width:10px;height:10px;border-radius:50%;background:#7bd88f;flex:none}
.kp-dot--on{background:#ff5a5a}
.kp-title{font-weight:700;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kp-share{margin-left:auto;border:0;border-radius:8px;padding:8px 12px;font:600 14px system-ui,sans-serif;background:#fff;color:#7B1E2B;cursor:pointer;flex:none}
.kp-share--on{background:#B22234;color:#fff}
.kp-share:disabled{opacity:.4}
.kp-sec{background:rgba(255,255,255,.06);border-radius:10px;padding:8px}
.kp-sec--chat{display:flex;flex-direction:column;min-height:0;flex:1}
.kp-label{font-size:12px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:rgba(255,255,255,.6);margin-bottom:6px}
.kp-none{font-size:13px;color:rgba(255,255,255,.45)}
.kp-row{display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:8px;margin-top:4px}
.kp-row--hand{background:#C9A227;color:#1c1c1c;font-weight:700}
.kp-row--live{background:#1f5f3a}
.kp-name{min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kp-btn{border:0;border-radius:8px;padding:8px 10px;font:600 14px system-ui,sans-serif;background:rgba(255,255,255,.9);color:#2B1A1C;cursor:pointer;flex:none}
.kp-btn--go{background:#7B1E2B;color:#fff}
.kp-btn:disabled{opacity:.4}
.kp-chat{flex:1;min-height:60px;overflow-y:auto;display:flex;flex-direction:column;gap:4px}
.kp-msg{font-size:15px;word-break:break-word}
.kp-msg--mine{color:rgba(255,255,255,.6)}
.kp-send{display:flex;gap:6px;margin-top:8px}
.kp-send input{flex:1;min-width:0;border:1px solid rgba(255,255,255,.3);border-radius:8px;background:rgba(255,255,255,.1);color:#fff;padding:8px;font:15px system-ui,sans-serif}
`;
