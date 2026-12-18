import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { currentStaff } from "@/lib/admin/session";
import { classTeacherNames, findClass, noteTokenIssued, teachesBatch } from "@/lib/admin/classes";
import { liveConfigured, liveDomain, mintToken, recordingConfigured } from "@/lib/live/jitsi";
import JitsiRoom from "@/components/live/JitsiRoom";
import FullscreenButton from "@/components/live/FullscreenButton";
import BoardCodeButton from "@/components/live/BoardCodeButton";
import { boardCodeForClass, endClassFromRoom } from "@/app/admin/actions";

export const dynamic = "force-dynamic";

/**
 * The teacher in their own room.
 *
 * The moderator token is minted here, on the server, and handed to the embed.
 * It is never a query parameter and never reaches a link, because a URL is the
 * one thing a person copies and forwards without thinking.
 */
export default async function TeacherRoom({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const staff = await currentStaff();
  if (!staff) redirect("/admin");

  const live = await findClass(id);
  if (!live) notFound();

  if (staff.role !== "admin" && !(await teachesBatch(staff.staff_id, live.batch_id))) {
    redirect("/admin?tab=classes");
  }

  if (!liveConfigured()) {
    return (
      <Shell title={live.title}>
        <p className="text-sm text-[#B22234]">
          The live class server is not configured on this deployment, so no room can be opened.
          Set <code>KIDS_JITSI_DOMAIN</code> and <code>KIDS_JITSI_SECRET</code>, then come back.
        </p>
        <p className="mt-3 text-xs text-[#6B5B5D]">
          The checklist for standing that server up is in{" "}
          <code>docs/live-class-server.md</code>.
        </p>
      </Shell>
    );
  }

  if (live.cancelled_at) {
    return (
      <Shell title={live.title}>
        <p className="text-sm text-[#B22234]">This class was cancelled.</p>
      </Shell>
    );
  }

  /**
   * Opening this page does not open the class.
   *
   * A teacher may want to look at the room before they are ready — check their
   * microphone, or read the register from the last one. Starting is a button on
   * the console, and it is the only thing that lets a student in.
   */
  if (!live.started_at) {
    return (
      <Shell title={live.title}>
        <p className="text-sm text-[#4A3A3C]">
          This class has not been started yet, so nobody can join it — including you.
        </p>
        <p className="mt-2 text-xs text-[#6B5B5D]">
          Go back to Classes and press <strong>Open the room</strong>. Students can join from the
          moment you do, and not before.
        </p>
      </Shell>
    );
  }

  const token = mintToken(live.room, {
    id: staff.staff_id,
    name: staff.full_name,
    moderator: true,
  });
  await noteTokenIssued(live.id, { staffId: staff.staff_id, moderator: true });
  const teachers = await classTeacherNames(live.batch_id);

  return (
    /* h-dvh, not h-screen. 100vh on a phone counts the strip behind the
       browser's own toolbar, so Jitsi's toolbar - mic, camera, the ⋯ menu -
       sat underneath Brave's bottom bar and teachers saw no options at all
       (6 Dec 2026). dvh is the part of the screen actually visible. */
    <main className="flex h-dvh flex-col bg-[#FDFBF7] text-[#2B1A1C]">
      {/* One short line: on a sideways phone every pixel of height is the
          board's. The batch is dropped below `sm`; the title truncates. */}
      <header className="flex shrink-0 items-center gap-3 border-b border-[#F2E9DA] px-3 py-1.5">
        <Link href="/admin?tab=classes" className="text-[#7B1E2B]" aria-label="Back to classes">
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <h1 className="min-w-0 truncate text-sm font-bold">{live.title}</h1>
        <span className="hidden min-w-0 truncate text-xs text-[#6B5B5D] sm:inline">
          {live.batch_name}
          {live.subject ? ` · ${live.subject}` : ""} · {live.attended} joined
        </span>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <BoardCodeButton getCode={boardCodeForClass.bind(null, id)} />
          <FullscreenButton skippable={staff.role === "admin"} />
        </div>
      </header>

      {/* `relative`, because JitsiRoom fills its parent absolutely. */}
      <div className="relative min-h-0 grow">
        <JitsiRoom
          domain={liveDomain()}
          room={live.room}
          jwt={token}
          displayName={staff.full_name}
          subject={live.title}
          moderator
          teacherNames={teachers}
          record={recordingConfigured()}
          onLeave="/admin?tab=classes"
          /* Finishing the lesson happens where the lesson is. Before this, a
             teacher pressed Jitsi's "end meeting", the room emptied, and the
             console still said HAPPENING NOW — because ending a CALL and
             ending a CLASS are two different facts and only one was written
             down. They then had to leave and find a second button on a list. */
          onEndClass={endClassFromRoom.bind(null, id)}
        />
      </div>
    </main>
  );
}

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#FBF7EF] px-6 py-12 text-[#2B1A1C]">
      <div className="w-full max-w-md rounded-[14px] border border-[#F2E9DA] bg-white p-6">
        <h1 className="mb-4 text-sm font-bold">{title}</h1>
        {children}
        <Link
          href="/admin?tab=classes"
          className="mt-5 inline-block text-sm font-semibold text-[#7B1E2B] underline underline-offset-2"
        >
          Back to classes
        </Link>
      </div>
    </main>
  );
}
