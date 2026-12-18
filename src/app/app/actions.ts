"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { signIn, claimAccount, claimCheck, logAppEvent } from "@/lib/app/accounts";
import {
  applyAsGuest,
  applyToRegister,
  applicationForDevice,
  findMyUid,
  type PendingApplication,
} from "@/lib/app/registrations";
import { fileCorrections, dobFromParts } from "@/lib/app/corrections";
import { requireStudent } from "@/lib/app/gate";
import { passwordProblem } from "@/lib/app/passwords";
import { createSession, destroySession, sessionUid } from "@/lib/app/session";
import { bindDevice, readDeviceId } from "@/lib/app/devices";
import { askToOpen, doorStatus, takeHandoff, type DoorStatus } from "@/lib/app/handoff";
import { tenDigits } from "@/lib/admin/claim-match";
import {
  signInRefusal,
  claimRefusal,
  askRefusal,
  registerRefusal,
  guestRefusal,
  doorHref,
  alreadyRegisteredRefusal,
  alreadyAppliedRefusal,
  findIdRefusal,
  wayForMatch,
  type DoorRefusal,
} from "@/lib/app/door-sentences";

/**
 * Bind the account to the phone it was just opened on, then issue the session
 * for that phone. Phase 0.
 *
 * Done here, in the two actions that hand out a session, rather than anywhere
 * a page might reach: binding is an event, and the event is signing in. The
 * device id arrives as a hidden field from DeviceField; a missing one yields an
 * unbound session and never a refusal.
 */
async function startSession(uid: string, formData: FormData): Promise<void> {
  const deviceId = readDeviceId(formData.get("deviceId"));
  const userAgent = (await headers()).get("user-agent");
  await bindDevice(uid, deviceId, userAgent);
  await createSession(uid, deviceId);
}

/**
 * The front door's server actions.
 *
 * Every one of these runs on the server and returns a sentence, not a code.
 * Design 4a is built around the two refusals reading differently, so the shape
 * returned carries which field to redden as well as what to say.
 */

export type FormState = {
  /** Which control is wrong, so the form can redden it. */
  field?: "uid" | "password" | "dob" | "phone";
  message?: string;
  /** A second line offering the way out — "Reset my password", and so on. */
  action?: { label: string; href: string };
  /** Kept so a failed submission does not empty the field the student just filled. */
  uid?: string;
};

/** A shared refusal (src/lib/app/door-sentences.ts), as this form's state. */
const asState = <F extends FormState["field"]>(r: DoorRefusal<NonNullable<F>>, uid: string): FormState => ({
  field: r.field,
  message: r.message,
  ...(r.next ? { action: { label: r.next.label, href: doorHref(r.next, uid) } } : {}),
  uid,
});

export async function signInAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const uid = String(formData.get("uid") ?? "").replace(/\D/g, "");
  const password = String(formData.get("password") ?? "");

  if (uid.length !== 9) {
    return { field: "uid", message: "Type the 9 digits on your KIDS card.", uid };
  }
  if (!password) {
    return { field: "password", message: "Type your password.", uid };
  }

  const result = await signIn(uid, password);

  if (result.ok) {
    await startSession(uid, formData);
    // An office-issued password is a one-time key, never a standing password.
    // schema.sql promises the student "is made to choose a new one before
    // anything else happens"; this is the line that makes that true. Without
    // it, must_change was written and never read, and a password a teacher
    // knows would quietly become the child's permanent one.
    if (result.mustChange) redirect("/app/profile/password?must=1");
  } else {
    // The sentences are shared with the app: src/lib/app/door-sentences.ts.
    return asState(signInRefusal(result), uid);
  }

  // Outside the switch, and outside any try: redirect() works by throwing.
  redirect("/app");
}

export async function claimAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const uid = String(formData.get("uid") ?? "").replace(/\D/g, "");
  const day = String(formData.get("dobDay") ?? "").trim();
  const month = String(formData.get("dobMonth") ?? "").trim();
  const year = String(formData.get("dobYear") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const phone = tenDigits(String(formData.get("guardianPhone") ?? ""));

  if (uid.length !== 9) {
    return { field: "uid", message: "Type the 9 digits on your KIDS card.", uid };
  }
  if (!day || !month || !year) {
    return { field: "dob", message: "Type your date of birth as day, month and year.", uid };
  }

  if (!phone) {
    return { field: "phone", message: "Type your family's 10-digit mobile number, so the office can call if something is wrong.", uid };
  }
  const problem = passwordProblem(password, uid);
  if (problem) return { field: "password", message: problem, uid };

  const result = await claimAccount(uid, `${day}-${month}-${year}`, password, phone);

  if (!result.ok) return asState(claimRefusal(result), uid);

  await startSession(uid, formData);
  redirect("/app");
}

export async function signOutAction(): Promise<void> {
  const uid = await sessionUid();
  if (uid) await logAppEvent(uid, "signout");
  await destroySession();
  // Not straight to the password box. Design 7a: the screen after sign-out says
  // the phone is clear and offers the next child the door — on a shared handset
  // that sentence is the whole point of having signed out.
  redirect("/app/sign-in?left=1");
}

/* ------------------------------------------------------- registration --- */

/**
 * "I am new to KIDS."
 *
 * Registration lives inside the app rather than on a web form, and that is a
 * product decision with a reason: a family who registers on a website has
 * credentials to keep and a second sign-in to get through when the app finally
 * arrives. Here they install once, apply, and the same installation is handed
 * its account the moment the office approves it (openApprovedAction, below).
 *
 * Nothing here creates a student. It creates an APPLICATION -- no UID, invisible
 * to the exam and to every published total -- and a named office account turns
 * it into a student later. See src/lib/admin/registrations.ts.
 */
export type RegisterState = {
  field?: "name" | "dob" | "class" | "school" | "phone";
  message?: string;
  ok?: boolean;
  /** Already on the register (26 Nov 2026): the way to their own account. */
  action?: { label: string; href: string };
  /** Offer "This is not me" -- only when the match is at another school. */
  notMe?: boolean;
};

export async function registerAction(
  _prev: RegisterState,
  formData: FormData,
): Promise<RegisterState> {
  const name = String(formData.get("name") ?? "").trim();
  const day = String(formData.get("dobDay") ?? "").trim().padStart(2, "0");
  const month = String(formData.get("dobMonth") ?? "").trim().padStart(2, "0");
  const year = String(formData.get("dobYear") ?? "").trim();
  const cls = String(formData.get("class") ?? "").trim().toUpperCase();
  const stream = String(formData.get("stream") ?? "").trim();
  const school = String(formData.get("school") ?? "").trim();
  const phone = String(formData.get("guardianPhone") ?? "").trim();
  const deviceId = readDeviceId(formData.get("deviceId"));

  if (name.length < 2) {
    return { field: "name", message: "Type the student's own name here, not the school's name." };
  }
  // "Other": staff, a teacher or a core member -- no date of birth, no school.
  if (cls === "OTHER") {
    const viewAs = String(formData.get("viewAs") ?? "").trim().toUpperCase();
    if (!["IX", "X", "XI", "XII"].includes(viewAs)) {
      return { field: "class", message: "Choose which class's app you want to see." };
    }
    const guest = await applyAsGuest({ name, view_as: viewAs, stream: stream || null, phone, device_id: deviceId });
    if (!guest.ok && guest.reason !== "already_pending") {
      const r = guestRefusal(guest.reason);
      return { field: r.field, message: r.message };
    }
    return { ok: true };
  }
  if (!/^\d{2}$/.test(day) || !/^\d{2}$/.test(month) || !/^\d{4}$/.test(year)) {
    return { field: "dob", message: "Type your date of birth as day, month and year." };
  }
  if (!["IX", "X", "XI", "XII"].includes(cls)) {
    return { field: "class", message: "Choose the class you are in this year." };
  }
  // The school arrives as "CTR-13|SC-04" — the pair that identifies a school.
  // `school_code` alone is a per-centre index and names twenty-one different
  // schools, so it is never sent or stored on its own.
  const [centreCode, schoolCode] = school.split("|");
  if (!centreCode || !schoolCode) {
    return { field: "school", message: "Choose your school from the list." };
  }

  const result = await applyToRegister({
    name,
    dob: `${day}-${month}-${year}`,
    class: cls,
    stream: cls === "XI" || cls === "XII" ? stream || null : null,
    centre_code: centreCode,
    school_code: schoolCode,
    guardian_phone: phone || null,
    device_id: deviceId,
    not_me: formData.get("notMe") === "1",
  });

  // "already_pending" is not an error worth a red box: they tapped twice.
  if (!result.ok && result.reason === "already_registered") {
    const r = alreadyRegisteredRefusal(result.matches, result.sameSchool);
    return {
      field: r.field,
      message: r.message,
      action: r.next ? { label: r.next.label, href: doorHref(r.next, r.uid) } : undefined,
      notMe: r.notMe,
    };
  }
  if (!result.ok && result.reason === "already_applied") {
    const r = alreadyAppliedRefusal(result.appliedAt);
    return { field: r.field, message: r.message };
  }
  if (!result.ok && result.reason !== "already_pending") {
    const r = registerRefusal(result.reason);
    return { field: r.field, message: r.message };
  }

  return { ok: true };
}

/**
 * What this phone applied for, if anything.
 *
 * Called from the client on mount rather than read during the render, because
 * the installation id lives in localStorage and a server component cannot see
 * it. One indexed lookup.
 */
export async function registrationStatusAction(
  deviceId: string,
): Promise<PendingApplication | null> {
  const id = readDeviceId(deviceId);
  if (!id) return null;
  return applicationForDevice(id);
}

/**
 * Step one of the claim screen: is this a child we can check by date of birth?
 *
 * Tells the screen only what sign-in already tells anybody who types a UID --
 * unknown, already open, or open to claim -- plus whether a date of birth is on
 * file. It never says whether a typed date is right: that is checked with the
 * password, in claimAction, so this cannot be used to guess a birthday.
 *
 * `no_dob` sends the child to the details step (father, phone), which goes to
 * the office as an "open my account" request instead of failing at the end.
 */
export async function claimCheckAction(rawUid: string): Promise<"unknown" | "claimed" | "no_dob" | "ok"> {
  return claimCheck(rawUid);
}

/* ---------------------------------------------------- office handoff --- */

/**
 * What this phone is waiting on. See src/lib/app/handoff.ts.
 *
 * Takes the device id as an argument, like registrationStatusAction, because it
 * lives in localStorage and only the client can read it.
 */
export async function doorStatusAction(deviceId: string): Promise<DoorStatus> {
  const id = readDeviceId(deviceId);
  if (!id) return { state: "none" };
  return doorStatus(id);
}

/**
 * Approved -- sign this phone in, with nothing typed.
 *
 * Returns only when there was nothing to open; on success it redirects, and the
 * first screen asks the child to choose their own password (the account was
 * opened with one nobody knows).
 */
export async function openApprovedAction(deviceId: string): Promise<{ opened: false }> {
  const id = readDeviceId(deviceId);
  const handed = id ? await takeHandoff(id) : null;
  if (!handed) return { opened: false };

  const userAgent = (await headers()).get("user-agent");
  await bindDevice(handed.uid, id, userAgent);
  await createSession(handed.uid, id);
  redirect(handed.mustChange ? "/app/profile/password?must=1&opened=1" : "/app");
}

export type AskState = { field?: "uid" | "name" | "father" | "phone"; message?: string; ok?: boolean };

/** "Ask KIDS to open my account." Filed from the phone that will use it. */
export async function askOfficeAction(_prev: AskState, formData: FormData): Promise<AskState> {
  const uid = String(formData.get("uid") ?? "").replace(/\D/g, "");
  const name = String(formData.get("name") ?? "");
  const father = String(formData.get("father") ?? "");
  const phone = tenDigits(String(formData.get("guardianPhone") ?? ""));
  // Only from the claim screen's hidden field, and only in the register's shape.
  const dob = String(formData.get("dob") ?? "").trim();

  if (uid.length !== 9) return { field: "uid", message: "Type the 9 digits on your KIDS card." };
  if (!phone) return { field: "phone", message: "Type your family's 10-digit mobile number." };

  const result = await askToOpen({
    uid,
    typedName: name,
    fatherName: father,
    guardianPhone: phone,
    typedDob: /^\d{2}-\d{2}-\d{4}$/.test(dob) ? dob : null,
    deviceId: readDeviceId(formData.get("deviceId")),
  });

  if (!result.ok) {
    const r = askRefusal(result.reason);
    return { field: r.field, message: r.message };
  }
  return { ok: true };
}

/* -------------------------------------------------------- corrections --- */

export type CorrectionState = { ok?: boolean; message?: string; filed?: number };

/**
 * "My details are wrong."
 *
 * The form arrives with every field filled in from the register, and only the
 * fields the student actually changed are filed -- each as its own request, so
 * the office can accept a corrected spelling and still query a class change.
 * Nothing on the register changes until the office approves.
 */
export async function requestCorrectionsAction(
  _prev: CorrectionState,
  formData: FormData,
): Promise<CorrectionState> {
  const student = await requireStudent();
  const note = String(formData.get("note") ?? "").trim().slice(0, 300) || null;

  // The same rules and sentences as the native app's /api/m/v1/details.
  const r = await fileCorrections(
    student.uid,
    {
      name: String(formData.get("name") ?? ""),
      dob: dobFromParts(formData.get("dobDay"), formData.get("dobMonth"), formData.get("dobYear")),
      class: String(formData.get("class") ?? ""),
      stream: String(formData.get("stream") ?? ""),
      school: String(formData.get("school") ?? ""),
    },
    note,
  );
  return r.ok ? { ok: true, filed: r.filed, message: r.message } : { message: r.message };
}

export type FindIdState = {
  field?: "name" | "dob" | "school";
  message?: string;
  found?: { uid: string; class: string; school_name: string; centre_name: string; label: string; href: string }[];
};

/**
 * "Find my User ID" (26 Nov 2026) -- the website's twin of /api/m/v1/door/find-id.
 * See findMyUid in src/lib/app/registrations.ts.
 */
export async function findIdAction(_prev: FindIdState, formData: FormData): Promise<FindIdState> {
  const day = String(formData.get("dobDay") ?? "").trim().padStart(2, "0");
  const month = String(formData.get("dobMonth") ?? "").trim().padStart(2, "0");
  const year = String(formData.get("dobYear") ?? "").trim();
  const [centreCode, schoolCode] = String(formData.get("school") ?? "").split("|");
  const deviceId = readDeviceId(formData.get("deviceId"));
  if (!/^\d{2}$/.test(day) || !/^\d{2}$/.test(month) || !/^\d{4}$/.test(year) || day === "00" || month === "00") {
    return { field: "dob", message: "Type your date of birth as day, month and a 4-digit year." };
  }
  if (!deviceId) return { field: "name", message: "This browser could not be recognised. Reload the page and try again." };
  const result = await findMyUid({
    name: String(formData.get("name") ?? ""),
    dob: `${day}-${month}-${year}`,
    centre_code: centreCode ?? "",
    school_code: schoolCode ?? "",
    device_id: deviceId,
  });
  if (!result.ok) return findIdRefusal(result.reason);
  return {
    found: result.matches.map((m) => {
      const next = wayForMatch(m);
      return {
        uid: m.uid,
        class: m.class,
        school_name: m.school_name,
        centre_name: m.centre_name,
        label: next.label,
        href: doorHref(next, m.uid),
      };
    }),
  };
}
