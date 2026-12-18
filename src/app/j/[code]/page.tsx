import type { Metadata } from "next";
import Image from "next/image";
import { uidFromJoinCode } from "@/lib/app/join-link";
import { findStudent } from "@/lib/exam/db";
import { findAccount, logAppEvent } from "@/lib/app/accounts";
import { STORE } from "@/lib/app/native-build";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Join the KIDS app",
  robots: { index: false, follow: false },
};

/**
 * www.kidskolkata.org/j/<code> — the family's own link (src/lib/app/join-link.ts).
 *
 * WhatsApp opens links in a browser, not in apps, so this page sits between:
 * the child's User ID, then one button that opens the KIDS app on its Join
 * screen. On Android the button is an intent:// link, so a phone without the
 * app is taken to Google Play instead. Play does not hand the code on after
 * installing, so the page says plainly: install, then tap the link again.
 *
 * Every open is logged (app_events 'join_link'), so the office can call the
 * families who opened it and still did not join.
 */
export default async function JoinLink({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const uid = uidFromJoinCode(code);
  const student = uid ? await findStudent(uid) : null;

  if (!uid || !student || student.is_demo) {
    return (
      <Page>
        <h1 className="text-2xl font-bold text-[#7a1f2b]">This link is not right</h1>
        <p className="mt-3 text-base text-[#3d2b1f]">Ask the KIDS office to send it to you again.</p>
      </Page>
    );
  }

  const onApp = Boolean(await findAccount(uid));
  await logAppEvent(uid, "join_link", { at: "web" });

  const play = STORE.android;
  const intent = `intent://join?c=${encodeURIComponent(code)}#Intent;scheme=kidsset;package=org.kidskolkata.set;S.browser_fallback_url=${encodeURIComponent(play)};end`;
  const grouped = `${uid.slice(0, 3)} ${uid.slice(3, 6)} ${uid.slice(6)}`;

  return (
    <Page>
      <p className="text-sm font-semibold uppercase tracking-wide text-[#a0782c]">SET 2026 · Phase 2 · 3 January</p>
      <h1 className="mt-2 text-2xl font-bold text-[#7a1f2b]">{student.name}</h1>
      <p className="mt-1 text-sm text-[#3d2b1f]">
        Class {student.class} · {student.school_name}
      </p>

      <div className="mt-5 rounded-xl border-2 border-[#d4a64a] bg-white px-4 py-3">
        <p className="text-xs uppercase tracking-wide text-[#6b5a4a]">Your User ID</p>
        <p className="font-mono text-3xl font-bold tracking-wider text-[#3d2b1f]">{grouped}</p>
      </div>

      {onApp ? (
        <p className="mt-6 text-base text-[#3d2b1f]">
          You are already on the KIDS app. Open it and sign in. If you cannot, ask the KIDS office.
        </p>
      ) : (
        <>
          <p className="mt-6 text-base leading-relaxed text-[#3d2b1f]">
            The Phase 2 exam is taken <b>in the KIDS app</b>. Tap the button, then tap <b>Join</b>. The KIDS
            office will open your account — no password needed.
          </p>
          <a
            href={intent}
            className="mt-5 block rounded-xl bg-[#7a1f2b] px-5 py-4 text-center text-lg font-bold text-[#fdf6e8]"
          >
            Open in the KIDS app
          </a>
          <p className="mt-6 text-sm leading-relaxed text-[#3d2b1f]">
            <b>No app yet?</b> Get <b>KIDS EDU UDAAN</b> from Google Play, then come back to this message and
            tap the link again.
          </p>
          <a
            href={play}
            className="mt-3 block rounded-xl border-2 border-[#7a1f2b] px-5 py-3 text-center font-semibold text-[#7a1f2b]"
          >
            Get it on Google Play
          </a>
        </>
      )}
    </Page>
  );
}

function Page({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-screen bg-[#fdf6e8] px-5 py-8">
      <div className="mx-auto max-w-md">
        <Image src="/kids-icon.png" alt="KIDS" width={56} height={56} className="mb-5 rounded-xl" />
        {children}
      </div>
    </main>
  );
}
