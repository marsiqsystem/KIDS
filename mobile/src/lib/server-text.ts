/**
 * Sentences the server builds in English ("Class X", "3 subjects", a
 * notice's body), put into the app's language on the phone. The server
 * answers every build the same way; a sentence not known here passes through
 * t() and, untranslated, shows as sent.
 *
 * Each pattern mirrors one sentence in the website's code — keep them in step:
 *   notices        src/lib/app/notices.ts
 *   details reply  src/lib/app/corrections.ts (fileCorrections)
 * Whatever the office or a teacher wrote (a post, a reason) is never touched.
 */
type T = (en: string, vars?: Record<string, string | number>) => string;

const PATTERNS: { match: RegExp; en: string; vars?: (m: RegExpExecArray, t: T) => Record<string, string> }[] = [
  { match: /^Class (\S+)$/, en: "Class {c}", vars: (m) => ({ c: m[1] }) },
  { match: /^(\d+) subjects$/, en: "{n} subjects", vars: (m) => ({ n: m[1] }) },
  // ---- when (notices.ts agoInDays / inDays)
  { match: /^(\d+) days ago$/, en: "{n} days ago", vars: (m) => ({ n: m[1] }) },
  { match: /^in (\d+) days$/, en: "in {n} days", vars: (m) => ({ n: m[1] }) },
  // ---- notices
  {
    match: /^SET 2026 · (.+)\. Your marks, your ranks and your answer sheet are on your record now\.$/,
    en: "SET 2026 · {w}. Your marks, your ranks and your answer sheet are on your record now.",
    vars: (m) => ({ w: m[1] }),
  },
  {
    match: /^Closes (.+)\. Your invigilator will read out the centre PIN — you cannot start without it\.$/,
    en: "Closes {time}. Your invigilator will read out the centre PIN — you cannot start without it.",
    vars: (m) => ({ time: m[1] }),
  },
  { match: /^A paper opens (.+)$/, en: "A paper opens {when}", vars: (m, t) => ({ when: serverText(m[1], t) }) },
  {
    match: /^(\d+) minutes, one attempt, and it closes at (.+) for everybody however late you start\. Read the rules before the morning\.$/,
    en: "{n} minutes, one attempt, and it closes at {time} for everybody however late you start. Read the rules before the morning.",
    vars: (m) => ({ n: m[1], time: m[2] }),
  },
  { match: /^1 question left\. The ones you did not reach are still unseen\.$/, en: "1 question left. The ones you did not reach are still unseen." },
  {
    match: /^(\d+) questions left\. The ones you did not reach are still unseen\.$/,
    en: "{n} questions left. The ones you did not reach are still unseen.",
    vars: (m) => ({ n: m[1] }),
  },
  { match: /^(\d+) questions, about three minutes\.$/, en: "{n} questions, about three minutes.", vars: (m) => ({ n: m[1] }) },
  // ---- the details reply
  {
    match: /^Sent to the KIDS office\. (It|They) will check it and change your record if it is right\.$/,
    en: "Sent to the KIDS office. They will check it and change your record if it is right.",
  },
];

export function serverText(text: string, t: T): string {
  for (const p of PATTERNS) {
    const m = p.match.exec(text);
    if (m) return t(p.en, p.vars?.(m, t));
  }
  return t(text);
}
