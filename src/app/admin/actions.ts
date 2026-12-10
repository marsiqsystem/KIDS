"use server";

import { revalidatePath } from "next/cache";
import { boardCode } from "@/lib/live/board";
import { redirect } from "next/navigation";
import { adminConfigured, keyIsValid } from "@/lib/admin/auth";
import {
  createStaff,
  hasAnyAdmin,
  logAdminEvent,
  oneTimePassword,
  resetStaffPassword,
  setOwnPassword,
  setStaffDisabled,
  signInStaff,
} from "@/lib/admin/staff";
import {
  addMembers,
  assignTeacher,
  createBatch,
  removeMember,
  setBatchArchived,
  unassignTeacher,
} from "@/lib/admin/batches";
import {
  cancelClass,
  createClass,
  endClass,
  findClass,
  setRecording,
  startClass,
  teachesBatch,
} from "@/lib/admin/classes";
import { createPost, findPost, retractPost } from "@/lib/admin/posts";
import { ensureClassServer, startClassServer } from "@/lib/live/class-server";
import { hideRecording, recordingsForClass } from "@/lib/admin/recordings";
import { resetAppPassword } from "@/lib/admin/app-passwords";
import {
  approveRegistration,
  editRegistration,
  officeAddStudent,
  pendingRegistrations,
  rejectRegistration,
} from "@/lib/admin/registrations";
import { openLockedOutAtSchool, type IssuedSheetRow } from "@/lib/admin/claims";
import {
  approveAccountRequest,
  approveMatchingRequests,
  editAccountRequest,
  rejectAccountRequest,
} from "@/lib/admin/account-requests";
import { approveCorrection, officeEditStudent, rejectCorrection } from "@/lib/admin/corrections";
import { addSchool, moveSchool, removeSchool, renameSchool } from "@/lib/admin/schools";
import {
  assignInvigilator,
  createMock,
  setAwardVisible,
  setIncompleteRule,
  istInstant,
  unassignInvigilator,
  schedulePaper,
  setResultsVisible,
  unschedulePaper,
} from "@/lib/admin/exams";
import {
  discardDraft,
  loadDraft,
  readQuestionSheet,
  removeLoadedSet,
  saveDraft,
} from "@/lib/admin/questions";
import { storeImage } from "@/lib/admin/question-images";
import type { DraftQuestion } from "@/lib/exam/question-check";
import { youtubeId } from "@/lib/content/video-overrides";
import { computeAward, computePaperResults } from "@/lib/exam/marking";
import {
  createStaffSession,
  currentStaff,
  destroyStaffSession,
  requireStaff,
} from "@/lib/admin/session";
import { hashPassword } from "@/lib/app/passwords";
import { sql } from "@/lib/exam/db";
import { headers } from "next/headers";
import {
  ALLOWED_MIME,
  MAX_FILE_BYTES,
  MAX_FILES_PER_POST,
  driveConfigured,
  fileInfo,
  inUploadsFolder,
  openUpload,
} from "@/lib/drive";

/**
 * Every write the control centre can make.
 *
 * Two rules hold across all of them, and both exist because this page can now
 * change a child's record rather than only display one:
 *
 *   1. Every action that changes something calls requireStaff("admin") FIRST.
 *      Hiding a button is not a permission check — the action is the door, and
 *      the door is what has to be locked.
 *   2. Every one of them lands in admin_events, through the library functions.
 *      That is the whole reason named accounts replaced the shared key.
 */

export type State = {
  ok?: boolean;
  message?: string;
  field?: string;
  /**
   * A one-time password to show the operator exactly once. It is never stored
   * in plaintext and never re-derivable — losing it means issuing another.
   */
  secret?: { staffId: string; password: string; who?: "staff" | "student" };
  /** A school's worth of one-time passwords. Shown once, like `secret`. */
  sheet?: IssuedSheetRow[];
};

const done = (message: string): State => ({ ok: true, message });

function refresh() {
  revalidatePath("/admin");
}

/* ------------------------------------------------------------ the first admin --- */

/**
 * Create the first admin from KIDS_ADMIN_KEY.
 *
 * The only thing the shared key can still do, and it can only do it while
 * hasAnyAdmin() is false — so it is a door that closes behind itself rather
 * than a permanent back way in. Re-checked here and not merely on the page,
 * because the page's check is a render and this is the actual write.
 */
export async function bootstrapAdmin(_prev: State, formData: FormData): Promise<State> {
  if (!adminConfigured()) {
    return { message: "KIDS_ADMIN_KEY is not set on this deployment.", field: "key" };
  }
  if (await hasAnyAdmin()) {
    return { message: "An admin already exists. Sign in instead.", field: "key" };
  }

  const key = String(formData.get("key") ?? "");
  const fullName = String(formData.get("fullName") ?? "").trim();

  if (!keyIsValid(key)) return { message: "That key is not correct.", field: "key" };
  if (!fullName) return { message: "Enter the name of the first admin.", field: "fullName" };

  // Written by hand rather than through createStaff, which requires a creator
  // that does not exist yet. 'bootstrap' is the actor in the audit trail, and
  // it appears exactly once in the life of a database.
  const password = oneTimePassword();
  await sql`
    insert into admin_staff (staff_id, full_name, role, password_hash, must_change, created_by)
    values ('A-0001', ${fullName}, 'admin', ${await hashPassword(password)}, true, null)
  `;
  await logAdminEvent("bootstrap", "staff_created", { kind: "staff", id: "A-0001" }, {
    role: "admin",
    name: fullName,
  });

  /**
   * Deliberately NO revalidatePath here, unlike every other action in this file.
   *
   * This one action changes which screen the page renders: the moment the row
   * exists, hasAnyAdmin() is true and AdminPage returns StaffSignIn instead of
   * Bootstrap. Revalidating swaps the component out — and takes with it the
   * only copy of the password that has just been generated, which is stored
   * nowhere and cannot be re-derived.
   *
   * That is not hypothetical. It happened on the first real bootstrap: the
   * account was created, the screen turned into a sign-in form, and the
   * password was lost, leaving the one admin locked out of his own control
   * centre. Bootstrap renders the password and offers a link; the navigation is
   * the operator's, taken once they have written it down.
   */
  return { ok: true, secret: { staffId: "A-0001", password } };
}

/* ------------------------------------------------------------- signing in --- */

export async function signIn(_prev: State, formData: FormData): Promise<State> {
  const staffId = String(formData.get("staffId") ?? "").trim().toUpperCase();
  const password = String(formData.get("password") ?? "");

  if (!staffId) return { message: "Enter your Staff ID.", field: "staffId" };
  if (!password) return { message: "Enter your password.", field: "password" };

  const result = await signInStaff(staffId, password);
  if (!result.ok) return { message: result.message, field: result.field };

  await createStaffSession(result.staff.staff_id);
  refresh();
  return { ok: true };
}

export async function signOut(): Promise<void> {
  const staff = await requireStaff();
  await logAdminEvent(staff.staff_id, "signout", { kind: "staff", id: staff.staff_id });
  await destroyStaffSession();
  refresh();
}

/**
 * Replace a one-time password with one of your own.
 *
 * Available to teachers as well as admins — it is the one action a person
 * performs on their own account, so it takes no role.
 */
export async function changeOwnPassword(_prev: State, formData: FormData): Promise<State> {
  // Said in words, not thrown: a throw reaches the teacher as a bare error number.
  const staff = await currentStaff();
  if (!staff) {
    return {
      message:
        "This browser did not keep you signed in. Check that the phone's date and time are correct, then sign in again.",
      field: "password",
    };
  }
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");

  if (password.normalize("NFKC").length < 8) {
    // Eight, where the children get six. A staff password guards 9,714 records
    // rather than one, and a teacher is not typing it on a shared handset.
    return { message: "Use at least 8 characters.", field: "password" };
  }
  if (password !== confirm) return { message: "The two passwords do not match.", field: "confirm" };

  await setOwnPassword(staff.staff_id, password);
  refresh();
  return done("Password changed.");
}

/* ----------------------------------------------------------------- staff --- */

export async function createTeacher(_prev: State, formData: FormData): Promise<State> {
  const by = await requireStaff("admin");

  const fullName = String(formData.get("fullName") ?? "").trim();
  const role = String(formData.get("role") ?? "teacher") === "admin" ? "admin" : "teacher";
  const phone = String(formData.get("phone") ?? "").trim();

  if (!fullName) return { message: "Enter a name.", field: "fullName" };

  const { staffId, password } = await createStaff({
    fullName,
    role,
    phone: phone || null,
    by: by.staff_id,
  });

  refresh();
  return { ok: true, secret: { staffId, password } };
}

export async function resetPassword(_prev: State, formData: FormData): Promise<State> {
  const by = await requireStaff("admin");
  const staffId = String(formData.get("staffId") ?? "");
  if (!staffId) return { message: "No account named." };

  const password = await resetStaffPassword(staffId, by.staff_id);
  refresh();
  return { ok: true, secret: { staffId, password } };
}

export async function toggleStaffDisabled(_prev: State, formData: FormData): Promise<State> {
  const by = await requireStaff("admin");
  const staffId = String(formData.get("staffId") ?? "");
  const disable = String(formData.get("disable") ?? "") === "1";

  if (staffId === by.staff_id) {
    // The one guard worth hardcoding: an office of one admin who switches
    // themselves off has locked everybody out of the control centre, and the
    // only way back is the bootstrap door, which is closed.
    return { message: "You cannot switch off your own account." };
  }

  await setStaffDisabled(staffId, disable, by.staff_id);
  refresh();
  return done(disable ? "Account switched off." : "Account switched back on.");
}

/* --------------------------------------------------------------- batches --- */

export async function newBatch(_prev: State, formData: FormData): Promise<State> {
  const by = await requireStaff("admin");

  const name = String(formData.get("name") ?? "").trim();
  if (!name) return { message: "A batch needs a name.", field: "name" };

  try {
    await createBatch({
      name,
      classLabel: String(formData.get("classLabel") ?? ""),
      medium: String(formData.get("medium") ?? ""),
      notes: String(formData.get("notes") ?? ""),
      by: by.staff_id,
    });
  } catch (e) {
    // The unique index on lower(name) among live batches. Reported as the
    // sentence it actually means rather than a Postgres error string.
    if (String(e).includes("admin_batches_name_idx")) {
      return { message: "There is already a batch with that name.", field: "name" };
    }
    throw e;
  }

  refresh();
  return done(`Batch “${name}” created.`);
}

export async function archiveBatch(_prev: State, formData: FormData): Promise<State> {
  const by = await requireStaff("admin");
  const batchId = String(formData.get("batchId") ?? "");
  const archive = String(formData.get("archive") ?? "") === "1";

  await setBatchArchived(batchId, archive, by.staff_id);
  refresh();
  return done(archive ? "Batch retired." : "Batch reopened.");
}

/**
 * Add students to a batch from a pasted list.
 *
 * Accepts anything the office is likely to paste — commas, spaces, newlines —
 * because the list comes off a printout or a WhatsApp message, not out of a
 * form designed for this.
 */
export async function addToBatch(_prev: State, formData: FormData): Promise<State> {
  const by = await requireStaff("admin");
  const batchId = String(formData.get("batchId") ?? "");
  const raw = String(formData.get("uids") ?? "");

  const uids = raw.split(/[^0-9]+/).filter(Boolean);
  if (uids.length === 0) return { message: "Paste some User IDs first.", field: "uids" };

  const { added, already, unknown } = await addMembers(batchId, uids, by.staff_id);

  const parts: string[] = [];
  if (added.length) parts.push(`${added.length} added`);
  if (already.length) parts.push(`${already.length} already in this batch`);
  if (unknown.length) parts.push(`${unknown.length} not found: ${unknown.slice(0, 8).join(", ")}`);

  refresh();
  return { ok: unknown.length === 0, message: parts.join(" · ") };
}

export async function removeFromBatch(_prev: State, formData: FormData): Promise<State> {
  const by = await requireStaff("admin");
  await removeMember(
    String(formData.get("batchId") ?? ""),
    String(formData.get("uid") ?? ""),
    by.staff_id,
  );
  refresh();
  return done("Removed from the batch.");
}

/** Take every ticked student out of one batch. The ids here are User IDs. */
export async function removeManyFromBatch(_prev: State, formData: FormData): Promise<State> {
  const by = await requireStaff("admin");
  const batchId = String(formData.get("batchId") ?? "");
  const uids = idsFrom(formData);
  if (uids.length === 0) return { message: "Nothing was selected." };

  for (const uid of uids) await removeMember(batchId, uid, by.staff_id);
  refresh();
  return done(`Removed ${uids.length} from the batch.`);
}

export async function assignToBatch(_prev: State, formData: FormData): Promise<State> {
  const by = await requireStaff("admin");
  const batchId = String(formData.get("batchId") ?? "");
  const staffId = String(formData.get("staffId") ?? "");
  if (!staffId) return { message: "Choose a teacher.", field: "staffId" };

  await assignTeacher(batchId, staffId, String(formData.get("subject") ?? ""), by.staff_id);
  refresh();
  return done("Teacher assigned.");
}

export async function unassignFromBatch(_prev: State, formData: FormData): Promise<State> {
  const by = await requireStaff("admin");
  await unassignTeacher(
    String(formData.get("batchId") ?? ""),
    String(formData.get("staffId") ?? ""),
    by.staff_id,
  );
  refresh();
  return done("Teacher removed from the batch.");
}

/* --------------------------------------------------------- live classes --- */

/**
 * Who may act on one batch: the office, or a teacher who takes it.
 *
 * Not requireStaff("admin"), because a teacher must be able to open their own
 * room at six in the evening — or tell that batch the room has moved — without
 * ringing the office first. It says nothing about anybody ELSE's batch, and
 * nothing at all about writing to the whole register, which stays admin-only.
 */
async function requireBatchRights(batchId: string) {
  const staff = await requireStaff();
  if (staff.role === "admin") return staff;
  if (await teachesBatch(staff.staff_id, batchId)) return staff;
  throw new Error("You do not take that batch.");
}

/**
 * Read a date and a time out of the form as Kolkata wall-clock.
 *
 * The trap this exists for: `new Date("2026-09-12T18:00")` is parsed in the
 * SERVER's timezone, and the server is Vercel, which is UTC. A class typed as 6
 * pm would be stored as 6 pm UTC — half past eleven at night in Kolkata — and
 * every child would be told the wrong hour by a screen that looked right to the
 * person who typed it.
 *
 * Everyone in this programme is in one city, so the offset is a constant rather
 * than a per-user setting. If KIDS ever runs a batch in another timezone this
 * has to become a real choice, and it should fail loudly here rather than
 * quietly mislead.
 */
const IST = "+05:30";

function istWallClock(date: string, time: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  if (!/^\d{2}:\d{2}$/.test(time)) return null;

  const at = new Date(`${date}T${time}:00${IST}`);
  return Number.isNaN(at.getTime()) ? null : at;
}

export async function newClass(_prev: State, formData: FormData): Promise<State> {
  const batchId = String(formData.get("batchId") ?? "");
  if (!batchId) return { message: "Choose a batch.", field: "batchId" };

  const by = await requireBatchRights(batchId);

  const title = String(formData.get("title") ?? "").trim();
  if (!title) return { message: "Give the class a name.", field: "title" };

  const startsAt = istWallClock(
    String(formData.get("date") ?? ""),
    String(formData.get("time") ?? ""),
  );
  if (!startsAt) return { message: "Enter a date and a time.", field: "date" };

  // Said back in words because the date box follows the computer's own format:
  // on a machine set to US style, 01/12/2026 is 12 January, not 1 December. On
  // 23 Nov 2026 three classes meant for December were saved in January–June
  // 2026 that way, already in the past, so no student ever saw them.
  const inWords = startsAt.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  if (startsAt.getTime() < Date.now() - 60 * 60 * 1000) {
    return {
      message: `That is ${inWords}, which has already passed. Check the date: this computer may read day and month the other way round.`,
      field: "date",
    };
  }

  const minutes = Number(formData.get("minutes") ?? 90);
  if (!Number.isFinite(minutes) || minutes < 5 || minutes > 600) {
    return { message: "A class runs between 5 and 600 minutes.", field: "minutes" };
  }

  await createClass({
    batchId,
    title,
    subject: String(formData.get("subject") ?? ""),
    startsAt,
    minutes,
    by: by.staff_id,
  });

  // An extra class at an odd hour: the server may be put away for the night.
  // Starting it now gives it the 10–15 minutes it needs to boot.
  const server = await ensureClassServer(by.staff_id, `class scheduled: ${title}`);

  refresh();
  const note =
    server.state === "starting"
      ? " The class server was off and is starting now; it is ready in about 15 minutes."
      : server.state === "error"
        ? ` ${server.message}`
        : "";
  return done(`“${title}” scheduled for ${inWords}.${note}`);
}

/**
 * The console's "Start the class server". Any staff member: a teacher with an
 * extra class at eight in the evening must not need to ring the office.
 */
export async function startServer(_prev: State, _formData: FormData): Promise<State> {
  const by = await requireStaff();
  try {
    const started = await startClassServer(by.staff_id, "console");
    refresh();
    if (!started.ok) return { message: started.why };
    return done(
      started.already
        ? "The class server is already on (or starting)."
        : "Starting. The class server is ready in about 15 minutes.",
    );
  } catch (err) {
    console.error("Console class server start failed.", err);
    return { message: "Vultr did not accept the start. Try again in a minute, or tell the office." };
  }
}

/**
 * Open the room.
 *
 * Until this is pressed no student token is minted, so the class does not
 * merely look shut — it is shut.
 */
export async function openClass(_prev: State, formData: FormData): Promise<State> {
  const classId = String(formData.get("classId") ?? "");
  const live = await findClass(classId);
  if (!live) return { message: "No such class." };

  const by = await requireBatchRights(live.batch_id);

  // The room lives on a server that is destroyed each night. Opening a class
  // while it is away would put a teacher in a room that never loads. Only a
  // server known to be off or booting stops this; if Vultr cannot be asked,
  // carry on as before.
  const server = await ensureClassServer(by.staff_id, `class opened: ${live.title}`);
  // "starting" only counts while the box is young: a box up for half an hour
  // whose page was merely slow to answer must not keep a teacher out.
  const booting =
    server.state === "starting" && Date.now() - new Date(server.since).getTime() < 30 * 60_000;
  if (server.state === "off" || booting) {
    refresh();
    return {
      message:
        "The class server is starting (it is switched off when no class is on). " +
        "It is ready about 15 minutes after it started. Press Open the room again then.",
    };
  }

  await startClass(classId, by.staff_id);

  refresh();
  /**
   * Straight into the room, because that is what the button says.
   *
   * A teacher presses "Open the room" at the moment they are ready to teach,
   * not to read a confirmation and then press a second thing. Returning a
   * sentence here would leave them on the console with 65 students walking
   * into a room they are not in yet.
   */
  redirect(`/admin/class/${classId}`);
}

/**
 * End the class from inside the room.
 *
 * The console's "End the class" is a form on a list; this is the same act
 * reached from the one place a teacher actually is when a lesson finishes.
 * Until it existed, pressing Jitsi's own "end meeting" left the class LIVE in
 * our database: the room emptied, the console still said HAPPENING NOW, and a
 * student could walk back in. Jitsi ending a call and KIDS ending a class were
 * two different facts and only one of them was being recorded.
 *
 * Takes a plain id rather than a FormData because the caller is a click
 * handler, not a form.
 */
export async function endClassFromRoom(classId: string): Promise<void> {
  const live = await findClass(classId);
  if (!live) return;
  const by = await requireBatchRights(live.batch_id);
  await endClass(classId, by.staff_id);
  refresh();
}

/**
 * The code the board in the classroom types to join this class as the
 * teacher's second screen (src/lib/live/board.ts). Only for someone who takes
 * the batch, and only while the class is open.
 */
export async function boardCodeForClass(classId: string): Promise<{ code?: string; message?: string }> {
  const live = await findClass(classId);
  if (!live) return { message: "No such class." };
  await requireBatchRights(live.batch_id);
  if (!live.started_at || live.ended_at || live.cancelled_at) {
    return { message: "The class is not open, so no board can join it." };
  }
  return { code: boardCode(classId) };
}

export async function closeClass(_prev: State, formData: FormData): Promise<State> {
  const classId = String(formData.get("classId") ?? "");
  const live = await findClass(classId);
  if (!live) return { message: "No such class." };

  const by = await requireBatchRights(live.batch_id);
  await endClass(classId, by.staff_id);

  refresh();
  return done("Class ended. The room no longer admits anybody.");
}

export async function callOffClass(_prev: State, formData: FormData): Promise<State> {
  const classId = String(formData.get("classId") ?? "");
  const live = await findClass(classId);
  if (!live) return { message: "No such class." };

  const by = await requireBatchRights(live.batch_id);
  await cancelClass(classId, by.staff_id);

  refresh();
  return done("Class cancelled.");
}

/** The unlisted YouTube link, pasted in after the class. */
/**
 * Take one class recording off the students' screens. It also stops the Drive
 * link working, so a copy forwarded out of the app stops playing too. The file
 * itself stays in the Drive folder.
 */
export async function hideClassRecording(_prev: State, formData: FormData): Promise<State> {
  const classId = String(formData.get("classId") ?? "");
  const recordingId = String(formData.get("recordingId") ?? "");
  const live = await findClass(classId);
  if (!live) return { message: "No such class." };

  const by = await requireBatchRights(live.batch_id);
  const parts = await recordingsForClass(classId, true);
  if (!parts.some((r) => r.id === recordingId)) return { message: "No such recording." };

  await hideRecording(recordingId, by.staff_id);
  refresh();
  return done("Hidden. Students cannot see it and its link no longer plays.");
}

export async function saveRecording(_prev: State, formData: FormData): Promise<State> {
  const classId = String(formData.get("classId") ?? "");
  const live = await findClass(classId);
  if (!live) return { message: "No such class." };

  const by = await requireBatchRights(live.batch_id);
  const url = String(formData.get("url") ?? "").trim();

  if (url && !/^https?:\/\//i.test(url)) {
    return { message: "Paste the whole link, starting with https://", field: "url" };
  }

  await setRecording(classId, url, by.staff_id);
  refresh();
  return done(url ? "Recording link saved." : "Recording link removed.");
}


/* ------------------------------------------------------------------ posts --- */

/**
 * Write a post.
 *
 * Two audiences and a rule about who may reach them: an admin may write to
 * everybody, a teacher only to a batch they actually take. That is not a
 * courtesy — "everybody" is 9,714 children on the register, and a teacher who
 * takes one coaching batch has no business addressing all of them.
 *
 * The words are not sent anywhere. One row is written, and every student who
 * should see it works that out when they next open Notices.
 */
export async function writePost(_prev: State, formData: FormData): Promise<State> {
  const batchId = String(formData.get("batchId") ?? "").trim();

  const by = batchId ? await requireBatchRights(batchId) : await requireStaff("admin");

  const title = String(formData.get("title") ?? "").trim();
  if (!title) return { message: "Give the post a heading.", field: "title" };
  if (title.length > 120) return { message: "Keep the heading under 120 characters.", field: "title" };

  const body = String(formData.get("body") ?? "").trim();
  if (!body) return { message: "There is nothing to say in it yet.", field: "body" };
  if (body.length > 1200) return { message: "Keep a post under 1,200 characters.", field: "body" };

  /**
   * The attachments, by Drive id. The browser has already sent the bytes to
   * Drive (startPostUpload); what arrives here is only the id it was given.
   *
   * Nothing the browser says about a file is believed. Its name, type and size
   * are read back from Drive, and it must be in the KIDS uploads folder and
   * stamped with THIS person's staff id — so a post cannot claim a file somebody
   * else uploaded, or one that was never uploaded through this form.
   */
  const driveIds = [...new Set(formData.getAll("file").map(String).filter(Boolean))];
  if (driveIds.length > MAX_FILES_PER_POST) {
    return { message: `At most ${MAX_FILES_PER_POST} files on one post.` };
  }

  const files = [];
  for (const driveId of driveIds) {
    const f = await fileInfo(driveId).catch(() => null);
    if (!f || !inUploadsFolder(f) || f.by !== by.staff_id || !ALLOWED_MIME[f.mimeType]) {
      return { message: "One of the files did not finish uploading. Remove it and add it again." };
    }
    files.push({ driveId: f.id, name: f.name, mime: f.mimeType, bytes: f.size });
  }

  await createPost({ title, body, batchId: batchId || null, by: by.staff_id, files });

  refresh();
  return done(
    batchId
      ? "Posted. Everybody in that batch will see it in Notices."
      : "Posted to everybody with an app account.",
  );
}

/**
 * Open an upload for one file on a post that is being written.
 *
 * Returns a one-off Google Drive address; the browser sends the file straight
 * there (see openUpload for why it does not come through this server). Any
 * signed-in staff member may upload — a teacher with no batch can still not
 * POST one, because writePost checks the batch.
 *
 * A file uploaded and then never posted stays in the Drive folder, unattached
 * and unseen by any student. That is the cost of not routing the bytes through
 * Vercel, and it is a small one.
 */
export async function startPostUpload(input: {
  name: string;
  mime: string;
  bytes: number;
}): Promise<{ url: string } | { error: string }> {
  const by = await requireStaff();
  if (!driveConfigured()) {
    return { error: "Google Drive is not connected yet, so files cannot be attached." };
  }

  const name = String(input.name ?? "").trim().slice(0, 180) || "file";
  const mime = String(input.mime ?? "");
  const bytes = Number(input.bytes);

  if (!ALLOWED_MIME[mime]) {
    return { error: `${name}: only photos, PDFs, Word, PowerPoint, Excel and text files.` };
  }
  if (!Number.isFinite(bytes) || bytes <= 0) return { error: `${name} is empty.` };
  if (bytes > MAX_FILE_BYTES) {
    return { error: `${name} is over ${MAX_FILE_BYTES / 1024 / 1024} MB.` };
  }

  // The page's own origin, which Google needs in order to let the browser
  // finish the upload. Taken from the request, never from the client's word.
  const h = await headers();
  const origin =
    h.get("origin") ??
    `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host")}`;

  try {
    const url = await openUpload({ name, mime, bytes, staffId: by.staff_id, origin });
    return { url };
  } catch (err) {
    console.error("Drive: could not open an upload.", err);
    return { error: "Google Drive did not accept the file. Try again in a minute." };
  }
}

/**
 * Take a post down.
 *
 * It leaves every screen at once, including the students who have already read
 * it. A wrong date corrected is no use while the wrong one is still showing.
 */
export async function takePostDown(_prev: State, formData: FormData): Promise<State> {
  const id = String(formData.get("postId") ?? "");
  const post = await findPost(id);
  if (!post) return { message: "No such post." };
  if (post.retracted_at) return { message: "That post is already down." };

  const by = post.batch_id
    ? await requireBatchRights(post.batch_id)
    : await requireStaff("admin");

  await retractPost(id, by.staff_id);
  refresh();
  return done("Taken down. Nobody will see it again.");
}


/* -------------------------------------------------- a student's password --- */

/**
 * Clear a child's app password and issue a one-time one.
 *
 * This is what /app/reset sends them to the office for. It was a script until
 * now, which meant every forgotten password went through whoever had a terminal
 * and the .env file — one person.
 *
 * Admin only, deliberately, even though a teacher can post to their own batch
 * and open their own room. Those two acts are addressed to a class; this one
 * hands somebody the keys to one child's account, and "just me for now" is
 * where the office is. Widening it to a batch's teacher is a decision to take
 * when there are teachers, not a default to ship before there are.
 */
export async function resetStudentPassword(_prev: State, formData: FormData): Promise<State> {
  const by = await requireStaff("admin");
  const uid = String(formData.get("uid") ?? "").trim();

  try {
    const issued = await resetAppPassword(uid, by.staff_id);
    refresh();
    return {
      ok: true,
      message: issued.existed
        ? "Password cleared. They must choose a new one when they sign in."
        : "Account opened. They must choose their own password when they sign in.",
      // Shown once, and derivable from nothing afterwards. Losing it means
      // issuing another, which is two clicks.
      secret: { staffId: issued.uid, password: issued.password, who: "student" },
    };
  } catch (e) {
    return { message: e instanceof Error ? e.message : "That did not work." };
  }
}

/* ---------------------------------------------------------- applications --- */

/**
 * Approve one application: mint a UID and put the child on the register.
 *
 * The most consequential button in the control centre, which is why it is
 * admin-only (Umar's ruling, 13 September 2026: the main admin account approves)
 * and why it is checked here, in the action, rather than only by hiding the tab
 * from teachers.
 */
export async function approveApplication(_prev: State, formData: FormData): Promise<State> {
  const staff = await requireStaff("admin");
  const id = String(formData.get("registrationId") ?? "");
  if (!/^\d+$/.test(id)) return { message: "No application was named." };

  const result = await approveRegistration(id, staff.staff_id);
  if (!result.ok) {
    return result.reason === "not_pending"
      ? { message: "Somebody has already decided this one. Reload to see what they did." }
      : { message: result.detail };
  }

  refresh();
  return done(`Approved. Their User ID is ${result.uid}; their app opens the account by itself.`);
}

/**
 * Turn an application down.
 *
 * A reason is asked for and not required. When one is given the family sees it,
 * word for word, on the phone that applied -- so it is written to a parent, not
 * to a colleague. With none, they are told to contact the office, which is at
 * least never a silent disappearance.
 */
export async function rejectApplication(_prev: State, formData: FormData): Promise<State> {
  const staff = await requireStaff("admin");
  const id = String(formData.get("registrationId") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  if (!/^\d+$/.test(id)) return { message: "No application was named." };
  if (reason.length > 300) return { message: "Keep the reason under 300 characters.", field: "reason" };

  const changed = await rejectRegistration(id, staff.staff_id, reason);
  if (!changed) return { message: "Somebody has already decided this one. Reload to see what they did." };

  refresh();
  return done("Turned down. The family sees your reason on their phone.");
}

/**
 * Correct an application before deciding it -- after the office has rung the
 * family. Approving stays a separate press, so an edit can be read back first.
 */
export async function editApplication(_prev: State, formData: FormData): Promise<State> {
  const staff = await requireStaff("admin");
  const id = String(formData.get("registrationId") ?? "");
  if (!/^\d+$/.test(id)) return { message: "No application was named." };
  const f = (k: string) => String(formData.get(k) ?? "");

  const result = await editRegistration(id, staff.staff_id, {
    name: f("name"),
    dob: f("dob"),
    class: f("class"),
    stream: f("stream"),
    school: f("school"),
    guardian_phone: f("guardian_phone"),
  });
  if (!result.ok) return { message: result.message, field: result.field };

  refresh();
  return done(
    result.duplicates
      ? "Saved. The corrected name and date of birth match a student already on the register — look before approving."
      : "Saved. Read it back, then approve.",
  );
}

/**
 * Approve every clean application from one school at once.
 *
 * Applications arrive in school-shaped clumps, and a school's list checked
 * against the one its teacher sent is thirty decisions that are really one. So
 * this approves them together -- EXCEPT any the duplicate guard flagged. Those
 * are left in the queue for a person to open, because the whole cost of getting
 * a duplicate wrong is a child with two UIDs and two places in the merit list,
 * and that is not a decision to make in bulk.
 *
 * Sequential rather than parallel: each approval takes the next number off the
 * UID counter, and forty of them racing each other gains a few seconds against
 * a counter whose entire job is to be taken one at a time.
 */
export async function approveSchool(_prev: State, formData: FormData): Promise<State> {
  const staff = await requireStaff("admin");
  const centre = String(formData.get("centreCode") ?? "");
  const school = String(formData.get("schoolCode") ?? "");
  if (!centre || !school) return { message: "No school was named." };

  const group = (await pendingRegistrations(1000)).filter(
    (r) => r.centre_code === centre && r.school_code === school,
  );
  const clean = group.filter((r) => r.kind === "student" && r.duplicates.length === 0);
  const held = group.length - clean.length;

  let approved = 0;
  for (const r of clean.slice(0, 60)) {
    const result = await approveRegistration(r.id, staff.staff_id);
    if (result.ok) approved += 1;
    else if (result.reason === "no_prefix") return { message: result.detail };
  }

  refresh();
  const more = clean.length > 60 ? ` ${clean.length - 60} more are waiting; press it again.` : "";
  const kept = held ? ` ${held} flagged as a possible duplicate ${held === 1 ? "is" : "are"} still waiting for you.` : "";
  return done(`Approved ${approved}.${kept}${more}`);
}

/**
 * The ticked rows of a queue, from a BulkAction form: numeric ids only, each
 * once. Anything else in the list is dropped rather than trusted.
 */
function idsFrom(formData: FormData): string[] {
  const raw = String(formData.get("ids") ?? "").split(",");
  return [...new Set(raw.map((s) => s.trim()).filter((s) => /^\d+$/.test(s)))];
}

/** Sixty a press, like every other bulk button here: well inside one request's time. */
const BULK_LIMIT = 60;

function bulkSentence(verb: string, did: number, gone: number, more: number, tail = ""): State {
  const parts = [`${verb} ${did}.${tail}`];
  if (gone) parts.push(`${gone} had already been decided by somebody else.`);
  if (more) parts.push(`${more} more ticked were not reached; press it again.`);
  return { ok: did > 0, message: parts.join(" ") };
}

/**
 * Approve the ticked applications.
 *
 * Unlike approveSchool, a ticked application the duplicate guard flagged IS
 * approved: ticking it is the person opening it, and the confirm on the button
 * names how many flagged ones are in the selection. With no ticks at all
 * (`all=clean`), every clean application on the queue -- flagged ones left.
 */
export async function approveApplicationsAction(_prev: State, formData: FormData): Promise<State> {
  const staff = await requireStaff("admin");
  let ids = idsFrom(formData);
  if (formData.get("all") === "clean") {
    // Children only: a guest (staff, a teacher) is checked by ringing the phone,
    // one at a time, never swept in with a school's clean list.
    ids = (await pendingRegistrations(1000))
      .filter((r) => r.kind === "student" && r.duplicates.length === 0)
      .map((r) => r.id);
  }
  if (ids.length === 0) return { message: "Nothing was selected." };

  let approved = 0;
  let gone = 0;
  for (const id of ids.slice(0, BULK_LIMIT)) {
    const result = await approveRegistration(id, staff.staff_id);
    if (result.ok) approved += 1;
    else if (result.reason === "not_pending") gone += 1;
    else {
      refresh();
      return { message: `Approved ${approved}, then stopped: ${result.detail}` };
    }
  }

  refresh();
  return bulkSentence("Approved", approved, gone, Math.max(0, ids.length - BULK_LIMIT), " Their apps open the accounts by themselves.");
}

export async function rejectApplicationsAction(_prev: State, formData: FormData): Promise<State> {
  const staff = await requireStaff("admin");
  const ids = idsFrom(formData);
  const reason = String(formData.get("reason") ?? "").trim();
  if (ids.length === 0) return { message: "Nothing was selected." };
  if (reason.length > 300) return { message: "Keep the reason under 300 characters.", field: "reason" };

  let turned = 0;
  for (const id of ids.slice(0, BULK_LIMIT)) {
    if (await rejectRegistration(id, staff.staff_id, reason)) turned += 1;
  }
  refresh();
  const gone = Math.min(ids.length, BULK_LIMIT) - turned;
  return bulkSentence("Turned down", turned, gone, Math.max(0, ids.length - BULK_LIMIT));
}

/* ---------------------------------------------------------------- claims --- */

/**
 * Open every locked-out account at one school and return the sheet to print.
 *
 * "Locked out" is exact: no account and no date of birth, so the claim screen
 * has nothing to check them against and they cannot get in by themselves.
 */
export async function openSchoolAccounts(_prev: State, formData: FormData): Promise<State> {
  const staff = await requireStaff("admin");
  const centre = String(formData.get("centreCode") ?? "");
  const school = String(formData.get("schoolCode") ?? "");
  if (!centre || !school) return { message: "No school was named." };

  const sheet = await openLockedOutAtSchool(centre, school, staff.staff_id);
  if (sheet.length === 0) return { message: "Nobody at this school is locked out any more." };

  refresh();
  return {
    ok: true,
    message: `Opened ${sheet.length} accounts. Print this sheet now — the passwords are not stored and will not be shown again.`,
    sheet,
  };
}

/**
 * "Ask KIDS to open my account" -- approve one. The phone that asked signs
 * itself in; nobody is given a password. See src/lib/app/handoff.ts.
 */
export async function approveAccountRequestAction(_prev: State, formData: FormData): Promise<State> {
  const staff = await requireStaff("admin");
  const id = String(formData.get("requestId") ?? "");
  if (!/^\d+$/.test(id)) return { message: "No request was named." };

  const changed = await approveAccountRequest(id, staff.staff_id);
  if (!changed) return { message: "Somebody has already decided this one. Reload to see what they did." };

  refresh();
  return done("Approved. Their app opens the account by itself — nothing to send them.");
}

export async function rejectAccountRequestAction(_prev: State, formData: FormData): Promise<State> {
  const staff = await requireStaff("admin");
  const id = String(formData.get("requestId") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  if (!/^\d+$/.test(id)) return { message: "No request was named." };
  if (reason.length > 300) return { message: "Keep the reason under 300 characters.", field: "reason" };

  const changed = await rejectAccountRequest(id, staff.staff_id, reason);
  if (!changed) return { message: "Somebody has already decided this one. Reload to see what they did." };

  refresh();
  return done("Turned down. The child sees your reason on their phone.");
}

/** Correct a waiting request -- usually the User ID -- after ringing the family. */
export async function editAccountRequestAction(_prev: State, formData: FormData): Promise<State> {
  const staff = await requireStaff("admin");
  const id = String(formData.get("requestId") ?? "");
  if (!/^\d+$/.test(id)) return { message: "No request was named." };
  const f = (k: string) => String(formData.get(k) ?? "");

  const result = await editAccountRequest(id, staff.staff_id, {
    uid: f("uid"),
    typed_name: f("typed_name"),
    father_name: f("father_name"),
    guardian_phone: f("guardian_phone"),
  });
  if (!result.ok) return { message: result.message, field: result.field };

  refresh();
  return done(
    result.kind === "reset"
      ? `Saved. ${result.uid} already has an account, so this is now a forgotten-password request: approving signs every other phone out.`
      : "Saved. Read it back against the register, then approve.",
  );
}

/** Every matched first claim, sixty at a time. Matching rules: src/lib/admin/claim-match.ts. */
export async function approveMatchingRequestsAction(): Promise<State> {
  const staff = await requireStaff("admin");
  const { approved, more } = await approveMatchingRequests(staff.staff_id);
  refresh();
  if (approved === 0) return { message: "Nothing matched is left to approve in bulk — the rest need a look." };
  return done(`Approved ${approved} matched. Their apps open by themselves.${more ? ` ${more} more matched; press it again.` : ""}`);
}

/**
 * Approve the ticked account requests. A ticked forgotten-password request is
 * approved too -- the confirm names how many are in the selection. Where two
 * ticked requests ask for the same User ID, the first approved turns the other
 * down, and it is counted as already decided.
 */
export async function approveAccountRequestsAction(_prev: State, formData: FormData): Promise<State> {
  const staff = await requireStaff("admin");
  const ids = idsFrom(formData);
  if (ids.length === 0) return { message: "Nothing was selected." };

  let approved = 0;
  for (const id of ids.slice(0, BULK_LIMIT)) {
    if (await approveAccountRequest(id, staff.staff_id)) approved += 1;
  }
  refresh();
  const gone = Math.min(ids.length, BULK_LIMIT) - approved;
  return bulkSentence("Approved", approved, gone, Math.max(0, ids.length - BULK_LIMIT), " Their apps open by themselves.");
}

export async function rejectAccountRequestsAction(_prev: State, formData: FormData): Promise<State> {
  const staff = await requireStaff("admin");
  const ids = idsFrom(formData);
  const reason = String(formData.get("reason") ?? "").trim();
  if (ids.length === 0) return { message: "Nothing was selected." };
  if (reason.length > 300) return { message: "Keep the reason under 300 characters.", field: "reason" };

  let turned = 0;
  for (const id of ids.slice(0, BULK_LIMIT)) {
    if (await rejectAccountRequest(id, staff.staff_id, reason)) turned += 1;
  }
  refresh();
  const gone = Math.min(ids.length, BULK_LIMIT) - turned;
  return bulkSentence("Turned down", turned, gone, Math.max(0, ids.length - BULK_LIMIT));
}

/* ----------------------------------------------------------- corrections --- */

/**
 * The office corrects a student on the register, after a call. Admin-only, like
 * approving: it changes who the register says a child is. Written as approved
 * corrections so a reseed from the master workbook cannot revert it.
 */
export async function editStudentAction(_prev: State, formData: FormData): Promise<State> {
  const staff = await requireStaff("admin");
  const uid = String(formData.get("uid") ?? "");
  if (!/^\d{9}$/.test(uid)) return { message: "No student was named." };
  const f = (k: string) => String(formData.get(k) ?? "");

  const result = await officeEditStudent(uid, staff.staff_id, {
    name: f("name"),
    dob: f("dob"),
    class: f("class"),
    stream: f("stream"),
    school: f("school"),
    phone: f("phone"),
    note: f("note"),
  });
  if (!result.ok) return { message: result.message, field: result.field };

  refresh();
  return done(`Saved: ${result.changed.join(", ")}. It also goes into the Corrections export for the master workbook.`);
}


/** Change the register for every ticked correction. Stops at the first that throws, and says which. */
export async function approveCorrectionsAction(_prev: State, formData: FormData): Promise<State> {
  const staff = await requireStaff("admin");
  const ids = idsFrom(formData);
  if (ids.length === 0) return { message: "Nothing was selected." };

  let changed = 0;
  let gone = 0;
  for (const id of ids.slice(0, BULK_LIMIT)) {
    try {
      if (await approveCorrection(id, staff.staff_id)) changed += 1;
      else gone += 1;
    } catch (e) {
      refresh();
      return { message: `Changed ${changed}, then stopped: ${e instanceof Error ? e.message : "that did not work."}` };
    }
  }
  refresh();
  return bulkSentence("Changed", changed, gone, Math.max(0, ids.length - BULK_LIMIT), " Export the corrections for the master workbook when you can.");
}

export async function rejectCorrectionsAction(_prev: State, formData: FormData): Promise<State> {
  const staff = await requireStaff("admin");
  const ids = idsFrom(formData);
  const reason = String(formData.get("reason") ?? "").trim();
  if (ids.length === 0) return { message: "Nothing was selected." };
  if (reason.length > 300) return { message: "Keep the reason under 300 characters." };

  let left = 0;
  for (const id of ids.slice(0, BULK_LIMIT)) {
    if (await rejectCorrection(id, staff.staff_id, reason)) left += 1;
  }
  refresh();
  const gone = Math.min(ids.length, BULK_LIMIT) - left;
  return bulkSentence("Left as it was:", left, gone, Math.max(0, ids.length - BULK_LIMIT));
}

export async function approveCorrectionAction(_prev: State, formData: FormData): Promise<State> {
  const staff = await requireStaff("admin");
  const id = String(formData.get("correctionId") ?? "");
  if (!/^\d+$/.test(id)) return { message: "No correction was named." };
  try {
    const changed = await approveCorrection(id, staff.staff_id);
    if (!changed) return { message: "Somebody has already decided this one." };
  } catch (e) {
    return { message: e instanceof Error ? e.message : "That did not work." };
  }
  refresh();
  return done("Changed on the register. Export the corrections for the master workbook when you can.");
}

export async function rejectCorrectionAction(_prev: State, formData: FormData): Promise<State> {
  const staff = await requireStaff("admin");
  const id = String(formData.get("correctionId") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  if (!/^\d+$/.test(id)) return { message: "No correction was named." };
  if (reason.length > 300) return { message: "Keep the reason under 300 characters." };
  const changed = await rejectCorrection(id, staff.staff_id, reason);
  if (!changed) return { message: "Somebody has already decided this one." };
  refresh();
  return done("Left as it was. The student sees your reason.");
}

/* ----------------------------------------------------------------- exams --- */

export async function schedulePaperAction(_prev: State, formData: FormData): Promise<State> {
  const staff = await requireStaff("admin");
  const id = String(formData.get("paperId") ?? "");
  const startsAt = istInstant(String(formData.get("date") ?? ""), String(formData.get("time") ?? ""));
  if (!startsAt) return { message: "Choose a date and a start time.", field: "date" };

  const result = await schedulePaper(
    id,
    {
      startsAt,
      durationMinutes: Number(formData.get("duration") ?? 0),
      scanLeadMinutes: Number(formData.get("lead") ?? 0),
      requiresCheckin: formData.get("checkin") === "on",
    },
    staff.staff_id,
  );
  if (!result.ok) return { message: result.message };
  refresh();
  return done("Scheduled. It opens only once its questions are loaded for every class sitting it.");
}

export async function unschedulePaperAction(_prev: State, formData: FormData): Promise<State> {
  const staff = await requireStaff("admin");
  const result = await unschedulePaper(String(formData.get("paperId") ?? ""), staff.staff_id);
  if (!result.ok) return { message: result.message };
  refresh();
  return done("Taken off the calendar. Every screen now says no paper is open.");
}

export async function createMockAction(_prev: State, formData: FormData): Promise<State> {
  const staff = await requireStaff("admin");
  const result = await createMock(
    {
      name: String(formData.get("name") ?? ""),
      maxMarks: Number(formData.get("maxMarks") ?? 0),
      requiresCheckin: formData.get("checkin") === "on",
    },
    staff.staff_id,
  );
  if (!result.ok) return { message: result.message, field: "name" };
  refresh();
  return done(`Created ${result.code}. Schedule it below once its questions are ready.`);
}

/* --------------------------------------------------------------- results --- */

/**
 * Publish or withdraw a paper's results.
 *
 * Withdrawing Phase 1 hides 7,322 children's results from every screen at once,
 * including the public /set door. The button confirms; this does not ask again.
 */
export async function setResultsAction(_prev: State, formData: FormData): Promise<State> {
  const staff = await requireStaff("admin");
  const id = String(formData.get("paperId") ?? "");
  const visible = formData.get("visible") === "1";
  const result = await setResultsVisible(id, visible, staff.staff_id);
  if (!result.ok) return { message: result.message };
  refresh();
  return done(
    visible
      ? "Published. Students see these results the next time they look."
      : "Withdrawn. Every result page for this paper now says results are not published.",
  );
}

/* --------------------------------------------------------------- content --- */

/**
 * Set, remove or restore a chapter's video.
 *
 * `mode` is one of three, because they are three different decisions:
 *   set      use this YouTube video instead of whatever is there
 *   remove   this chapter should show no video at all
 *   restore  forget the office's change; show the reviewed file's video
 */
export async function setChapterVideo(_prev: State, formData: FormData): Promise<State> {
  const staff = await requireStaff("admin");
  const bucket = String(formData.get("bucket") ?? "");
  const chapter = String(formData.get("chapter") ?? "");
  const mode = String(formData.get("mode") ?? "set");
  if (!bucket || !chapter) return { message: "No chapter was named." };
  if (!["set", "remove", "restore"].includes(mode)) return { message: "Unknown change." };

  if (mode === "restore") {
    await sql`delete from content_video_overrides where bucket = ${bucket} and chapter = ${chapter}`;
  } else {
    let id: string | null = null;
    if (mode === "set") {
      id = youtubeId(String(formData.get("video") ?? ""));
      if (!id) return { message: "That is not a YouTube link or video id.", field: "video" };
    }
    const language = String(formData.get("language") ?? "").trim() || null;
    await sql`
      insert into content_video_overrides (bucket, chapter, video_id, language, set_by)
      values (${bucket}, ${chapter}, ${id}, ${language}, ${staff.staff_id})
      on conflict (bucket, chapter) do update
        set video_id = excluded.video_id, language = excluded.language,
            set_by = excluded.set_by, set_at = now()`;
  }

  await logAdminEvent(staff.staff_id, `video_${mode}`, undefined, { bucket, chapter });
  refresh();
  return done(
    mode === "restore"
      ? "Restored. Students see the original video within about a minute."
      : mode === "remove"
        ? "Removed. The chapter shows no video within about a minute."
        : "Saved. Students see the new video within about a minute.",
  );
}

/* ----------------------------------------------------------- invigilators --- */

export async function assignInvigilatorAction(_prev: State, formData: FormData): Promise<State> {
  const staff = await requireStaff("admin");
  const r = await assignInvigilator(
    String(formData.get("paperId") ?? ""),
    String(formData.get("centre") ?? ""),
    String(formData.get("staffId") ?? ""),
    staff.staff_id,
  );
  if (!r.ok) return { message: r.message };
  refresh();
  return done("Assigned. They open the desk from /admin/desk after signing in.");
}

export async function unassignInvigilatorAction(_prev: State, formData: FormData): Promise<State> {
  const staff = await requireStaff("admin");
  const r = await unassignInvigilator(
    String(formData.get("paperId") ?? ""),
    String(formData.get("centre") ?? ""),
    String(formData.get("staffId") ?? ""),
    staff.staff_id,
  );
  if (!r.ok) return { message: r.message };
  refresh();
  return done("Taken off the desk.");
}

/* --------------------------------------------------------- marking + award --- */

/**
 * Mark and rank a paper after it closes. Nothing a student can see changes: the
 * results are computed hidden, and published separately.
 */
export async function markPaperAction(_prev: State, formData: FormData): Promise<State> {
  const staff = await requireStaff("admin");
  const id = String(formData.get("paperId") ?? "");
  if (!/^\d+$/.test(id)) return { message: "No paper was named." };
  const r = await computePaperResults(id);
  if (!r.ok) return { message: r.message };
  await logAdminEvent(staff.staff_id, "paper_marked", undefined, { paper: id, sat: r.totals.sat });
  refresh();
  return done(
    `Marked ${r.totals.sat.toLocaleString("en-IN")} papers` +
      (r.totals.finalised ? `, ${r.totals.finalised} of them submitted automatically at closing time` : "") +
      `. Nothing is published yet.`,
  );
}

export async function setAwardRuleAction(_prev: State, formData: FormData): Promise<State> {
  const staff = await requireStaff("admin");
  const r = await setIncompleteRule(String(formData.get("seriesId") ?? ""), String(formData.get("rule") ?? ""), staff.staff_id);
  if (!r.ok) return { message: r.message };
  refresh();
  return done("Rule changed. Compute the award again to see what it does.");
}

export async function computeAwardAction(_prev: State, formData: FormData): Promise<State> {
  const staff = await requireStaff("admin");
  const seriesId = String(formData.get("seriesId") ?? "");
  const r = await computeAward(seriesId);
  if (!r.ok) return { message: r.message };
  await logAdminEvent(staff.staff_id, "award_computed", undefined, { students: r.students });
  refresh();
  return done(`Computed for ${r.students.toLocaleString("en-IN")} students. Check the lists below before publishing.`);
}

export async function setAwardVisibleAction(_prev: State, formData: FormData): Promise<State> {
  const staff = await requireStaff("admin");
  const visible = formData.get("visible") === "1";
  const r = await setAwardVisible(String(formData.get("seriesId") ?? ""), visible, staff.staff_id);
  if (!r.ok) return { message: r.message };
  refresh();
  return done(visible ? "The award is published. Students see it on My Record." : "The award is withdrawn.");
}


/* -------------------------------------------------------------- questions --- */

/**
 * Writing a paper in the control centre. Admin only, every one: these carry the
 * answer key, and a teacher who invigilates must not read a paper before it
 * opens. See src/lib/admin/questions.ts.
 *
 * Called directly from the editor rather than through a <form>, because what is
 * sent is fifty questions of state, not a handful of fields.
 */
export type QuestionResult = {
  ok: boolean;
  message: string;
  version?: string | null;
  problems?: string[];
  items?: DraftQuestion[];
};

export async function saveQuestionDraftAction(
  paperId: string,
  code: string,
  items: unknown,
  choice: unknown,
  version: string | null,
): Promise<QuestionResult> {
  const staff = await requireStaff("admin");
  const r = await saveDraft(paperId, code, items, choice, version, staff.staff_id);
  if (!r.ok) return { ok: false, message: r.message };
  return { ok: true, message: "Draft saved. Students see nothing until you load it into the paper.", version: r.version };
}

/** Save, then load. One button for the office; two steps on the server. */
export async function loadQuestionSetAction(
  paperId: string,
  code: string,
  items: unknown,
  choice: unknown,
  version: string | null,
): Promise<QuestionResult> {
  const staff = await requireStaff("admin");
  const saved = await saveDraft(paperId, code, items, choice, version, staff.staff_id);
  if (!saved.ok) return { ok: false, message: saved.message };
  const r = await loadDraft(paperId, code, staff.staff_id);
  if (!r.ok) return { ok: false, message: r.message, problems: r.problems, version: saved.version };
  refresh();
  return {
    ok: true,
    message: `Loaded ${r.count} questions. Students of this set are handed exactly these when the paper opens.`,
    version: null,
  };
}

export async function discardQuestionDraftAction(paperId: string, code: string): Promise<QuestionResult> {
  const staff = await requireStaff("admin");
  const r = await discardDraft(paperId, code, staff.staff_id);
  if (!r.ok) return { ok: false, message: r.message };
  refresh();
  return { ok: true, message: "Draft thrown away." };
}

export async function removeQuestionSetAction(paperId: string, code: string): Promise<QuestionResult> {
  const staff = await requireStaff("admin");
  const r = await removeLoadedSet(paperId, code, staff.staff_id);
  if (!r.ok) return { ok: false, message: r.message };
  refresh();
  return { ok: true, message: "Taken off the paper. Students of this set now see no paper open." };
}

/** Read an Excel sheet into the editor. Saves nothing; the office reviews it first. */
export async function readQuestionSheetAction(formData: FormData): Promise<QuestionResult> {
  const staff = await requireStaff("admin");
  const file = formData.get("sheet");
  if (!(file instanceof File) || file.size === 0) return { ok: false, message: "Choose an Excel file first." };
  if (file.size > 3_000_000) return { ok: false, message: "That file is over 3 MB. A question sheet is far smaller — is it the right file?" };
  const { items, problems } = await readQuestionSheet(await file.arrayBuffer(), staff.staff_id);
  if (!items.length) return { ok: false, message: "No questions could be read.", problems };
  return {
    ok: true,
    message: `Read ${items.length} questions from ${file.name}. Check them, then save.`,
    items,
    problems,
  };
}

/**
 * Store one diagram for the editor. The editor has already shrunk anything
 * large; this checks what the bytes really are and refuses anything else.
 */
export async function uploadQuestionImageAction(
  formData: FormData,
): Promise<{ ok: true; id: string } | { ok: false; message: string }> {
  const staff = await requireStaff("admin");
  const file = formData.get("image");
  if (!(file instanceof File) || file.size === 0) return { ok: false, message: "Choose a picture first." };
  return storeImage(new Uint8Array(await file.arrayBuffer()), staff.staff_id);
}

/* -------------------------------------------------- schools and centres --- */

/**
 * The office keeps the school list itself (Umar, 10 Nov 2026). Admin-only:
 * a school is where a child's UID comes from, and a move changes the centre
 * hundreds of children are filed under.
 */
export async function addSchoolAction(_prev: State, formData: FormData): Promise<State> {
  const staff = await requireStaff("admin");
  const f = (k: string) => String(formData.get(k) ?? "");
  const r = await addSchool({ name: f("name"), centre: f("centre"), newCentre: f("newCentre"), digit: f("digit") }, staff.staff_id);
  if (!r.ok) return { message: r.message, field: r.field };
  refresh();
  return done(r.message);
}

export async function moveSchoolAction(_prev: State, formData: FormData): Promise<State> {
  const staff = await requireStaff("admin");
  const f = (k: string) => String(formData.get(k) ?? "");
  const r = await moveSchool(f("school"), { centre: f("centre"), newCentre: f("newCentre") }, staff.staff_id);
  if (!r.ok) return { message: r.message };
  refresh();
  return done(r.message);
}

export async function renameSchoolAction(_prev: State, formData: FormData): Promise<State> {
  const staff = await requireStaff("admin");
  const r = await renameSchool(String(formData.get("school") ?? ""), String(formData.get("name") ?? ""), staff.staff_id);
  if (!r.ok) return { message: r.message };
  refresh();
  return done(r.message);
}

export async function removeSchoolAction(_prev: State, formData: FormData): Promise<State> {
  const staff = await requireStaff("admin");
  const r = await removeSchool(String(formData.get("school") ?? ""), staff.staff_id);
  if (!r.ok) return { message: r.message };
  refresh();
  return done(r.message);
}

/**
 * Put a child on the register from the office. Minted through the same
 * approval as an application from the app (src/lib/admin/registrations.ts).
 */
export async function addStudentAction(_prev: State, formData: FormData): Promise<State> {
  const staff = await requireStaff("admin");
  const f = (k: string) => String(formData.get(k) ?? "");
  const r = await officeAddStudent(staff.staff_id, {
    name: f("name"),
    dob: f("dob"),
    class: f("class"),
    stream: f("stream"),
    school: f("school"),
    guardian_phone: f("guardian_phone"),
    confirmed: formData.get("confirm") === "on",
  });
  if (!r.ok) {
    const seen = r.duplicates?.length
      ? ` Already on the register: ${r.duplicates.map((d) => `${d.uid} ${d.name}, class ${d.class}, ${d.school_name}`).join("; ")}.`
      : "";
    return { message: r.message + seen, field: r.field };
  }
  refresh();
  return done(`Added. User ID ${r.uid}. Give it to the family: they claim the account in the app with this User ID and the date of birth.`);
}
