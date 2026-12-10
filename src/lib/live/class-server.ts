import { sql } from "@/lib/exam/db";
import { logAdminEvent } from "@/lib/admin/staff";
import { closeOverrunClasses } from "@/lib/admin/classes";

/**
 * The class server is rented by the hour and lives only while classes can run.
 *
 * Vultr bills a powered-off server exactly like a running one, so "off" here
 * means DESTROYED. What survives the night is cheap:
 *
 *   - a reserved IP (the address live.kidskolkata.org points at), and
 *   - a snapshot of the configured box (Jitsi, Jibri, recorder, certificate).
 *
 * Each morning a Vercel cron (and the console's Start button, and opening or
 * scheduling a class) builds a fresh server from the newest snapshot on the
 * reserved IP. Each evening the box itself decides it is idle — nobody in a
 * room, Jibri not recording, no recording waiting to reach Drive — and asks
 * this app, signed, to snapshot it if needed and then destroy it
 * (scripts/live/kids-idle-stop.sh, /api/live/server). The box never holds the
 * Vultr key; only Vercel does.
 *
 * The one rule that keeps this safe: this code only ever touches a server
 * labelled LABEL whose main IP is the reserved IP. Anything else in the Vultr
 * account is invisible to it.
 *
 * Settings (Vercel env):
 *   VULTR_API_KEY          required
 *   KIDS_LIVE_IP           the reserved IP, e.g. live.kidskolkata.org's A record
 *   KIDS_LIVE_PLAN         default vhp-8c-16gb-amd
 *   KIDS_LIVE_REGION       default bom (Mumbai)
 *   KIDS_LIVE_FIREWALL     optional Vultr firewall group id to attach
 */

const API = "https://api.vultr.com/v2";
export const LABEL = "kids-live";
const SNAPSHOT_PREFIX = "kids-live ";
/** Snapshots kept after a new one completes: the new one and the one before. */
const KEEP_SNAPSHOTS = 2;

function settings() {
  return {
    key: process.env.VULTR_API_KEY ?? "",
    ip: process.env.KIDS_LIVE_IP ?? "",
    plan: process.env.KIDS_LIVE_PLAN || "vhp-8c-16gb-amd",
    region: process.env.KIDS_LIVE_REGION || "bom",
    firewall: process.env.KIDS_LIVE_FIREWALL || "",
  };
}

export function classServerManaged(): boolean {
  const s = settings();
  return Boolean(s.key && s.ip);
}

async function vultr<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method: init.method ?? "GET",
    headers: {
      authorization: `Bearer ${settings().key}`,
      ...(init.body ? { "content-type": "application/json" } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Vultr ${init.method ?? "GET"} ${path} → ${res.status} ${text.slice(0, 300)}`);
  }
  return (res.status === 204 ? {} : await res.json()) as T;
}

type Instance = {
  id: string;
  label: string;
  main_ip: string;
  status: string; // pending | active | suspended | resizing
  power_status: string; // running | stopped
  server_status: string; // none | locked | installingbooting | ok
  date_created: string;
};

type Snapshot = { id: string; description: string; status: string; date_created: string; size: number };

type ReservedIp = { id: string; subnet: string; instance_id: string; region: string };

/** Our server, or null. Only ever the labelled one on the reserved IP. */
async function ourInstance(): Promise<Instance | null> {
  const { instances } = await vultr<{ instances: Instance[] }>(
    `/instances?label=${encodeURIComponent(LABEL)}&per_page=50`,
  );
  const ip = settings().ip;
  return instances.find((i) => i.label === LABEL && i.main_ip === ip) ?? null;
}

async function ourSnapshots(): Promise<Snapshot[]> {
  const { snapshots } = await vultr<{ snapshots: Snapshot[] }>(`/snapshots?per_page=100`);
  return snapshots
    .filter((s) => s.description.startsWith(SNAPSHOT_PREFIX))
    .sort((a, b) => b.date_created.localeCompare(a.date_created));
}

async function newestCompleteSnapshot(): Promise<Snapshot | null> {
  return (await ourSnapshots()).find((s) => s.status === "complete") ?? null;
}

async function reservedIp(): Promise<ReservedIp | null> {
  const { reserved_ips } = await vultr<{ reserved_ips: ReservedIp[] }>(`/reserved-ips?per_page=100`);
  return reserved_ips.find((r) => r.subnet === settings().ip) ?? null;
}

/** Does the room's web page answer? A booted box from the snapshot serves it. */
async function roomAnswers(): Promise<boolean> {
  const domain = process.env.KIDS_JITSI_DOMAIN;
  if (!domain) return false;
  try {
    const res = await fetch(`https://${domain}/`, { cache: "no-store", signal: AbortSignal.timeout(4000) });
    return res.ok;
  } catch {
    return false;
  }
}

export type ServerState =
  | { state: "unmanaged" }
  | { state: "off" }
  | { state: "starting"; since: string }
  | { state: "on"; since: string }
  | { state: "error"; message: string };

export async function classServerState(): Promise<ServerState> {
  if (!classServerManaged()) return { state: "unmanaged" };
  try {
    const box = await ourInstance();
    if (!box) return { state: "off" };
    const booted = box.status === "active" && box.power_status === "running";
    if (booted && (await roomAnswers())) return { state: "on", since: box.date_created };
    return { state: "starting", since: box.date_created };
  } catch (err) {
    console.error("Class server state failed.", err);
    return { state: "error", message: "Could not reach Vultr to check the class server." };
  }
}

/**
 * Build today's server from the newest snapshot, on the reserved IP.
 * Does nothing if ours already exists. Safe to call as often as you like.
 */
export async function startClassServer(by: string, why: string): Promise<
  { ok: true; already: boolean } | { ok: false; why: string }
> {
  if (!classServerManaged()) return { ok: false, why: "The class server is not set up for start/stop." };

  if (await ourInstance()) return { ok: true, already: true };

  const [snapshot, ip] = await Promise.all([newestCompleteSnapshot(), reservedIp()]);
  if (!snapshot) return { ok: false, why: "There is no finished snapshot of the class server to start from." };
  if (!ip) return { ok: false, why: `The reserved IP ${settings().ip} is not in the Vultr account.` };
  if (ip.instance_id) {
    // Attached to something that is not ours (wrong label): never take it over.
    return { ok: false, why: "The reserved IP is attached to another server. Look in Vultr before going on." };
  }

  const s = settings();
  await vultr("/instances", {
    method: "POST",
    body: {
      region: s.region,
      plan: s.plan,
      snapshot_id: snapshot.id,
      reserved_ipv4: ip.id,
      label: LABEL,
      hostname: "live",
      enable_ipv6: false,
      backups: "disabled",
      ...(s.firewall ? { firewall_group_id: s.firewall } : {}),
    },
  });

  await logAdminEvent(by, "class_server_started", undefined, { why, snapshot: snapshot.description });
  return { ok: true, already: false };
}

/**
 * Start the server if it is off, without ever throwing: for the places where a
 * class is scheduled or opened and the server is the second thing on the line.
 */
export async function ensureClassServer(by: string, why: string): Promise<ServerState> {
  const now = await classServerState();
  if (now.state !== "off") return now;
  try {
    await startClassServer(by, why);
  } catch (err) {
    console.error("Class server start failed.", err);
    return { state: "error", message: "The class server is off and could not be started. Tell the office." };
  }
  return { state: "starting", since: new Date().toISOString() };
}

/** The box asks for a fresh snapshot of itself before it goes. */
export async function snapshotClassServer(): Promise<{ id: string } | { why: string }> {
  const box = await ourInstance();
  if (!box) return { why: "No class server is running." };
  const stamp = new Date().toISOString().slice(0, 16).replace("T", " ");
  const { snapshot } = await vultr<{ snapshot: Snapshot }>("/snapshots", {
    method: "POST",
    body: { instance_id: box.id, description: `${SNAPSHOT_PREFIX}${stamp}` },
  });
  await logAdminEvent("system", "class_server_snapshot", undefined, { id: snapshot.id });
  return { id: snapshot.id };
}

/** Status of one snapshot; once it is complete, older ones beyond KEEP_SNAPSHOTS go. */
export async function snapshotStatus(id: string): Promise<string> {
  const all = await ourSnapshots();
  const it = all.find((s) => s.id === id);
  if (!it) return "missing";
  if (it.status === "complete") {
    const complete = all.filter((s) => s.status === "complete");
    for (const old of complete.slice(KEEP_SNAPSHOTS)) {
      await vultr(`/snapshots/${old.id}`, { method: "DELETE" });
    }
  }
  return it.status;
}

/**
 * Anything on the timetable that means the server must stay: a class open
 * now, or one still to come today.
 */
async function classDueOrOpen(): Promise<string | null> {
  await closeOverrunClasses();
  const rows = (await sql`
    select title, started_at
      from admin_classes
     where cancelled_at is null and ended_at is null
       and (started_at is not null
            -- scheduled, not opened: anything still to come today (Kolkata), so a
            -- 9 pm extra class keeps the server up through a quiet 8 pm. But a
            -- 7 pm class nobody opened must not keep it up all night.
            or (starts_at >= now() - interval '30 minutes'
                and (starts_at at time zone 'Asia/Kolkata')::date
                    = (now() at time zone 'Asia/Kolkata')::date))
     order by starts_at
     limit 1
  `) as { title: string; started_at: string | null }[];
  if (!rows.length) return null;
  return rows[0].started_at ? `“${rows[0].title}” is open.` : `“${rows[0].title}” is still to come today.`;
}

/** The box asks to be destroyed. Refused while a class is due, or if tomorrow could not start. */
export async function destroyClassServer(): Promise<{ ok: true } | { ok: false; why: string }> {
  const box = await ourInstance();
  if (!box) return { ok: true };

  const due = await classDueOrOpen();
  if (due) return { ok: false, why: due };

  // Never throw away the only way back.
  if (!(await newestCompleteSnapshot())) {
    return { ok: false, why: "No finished snapshot exists; destroying now would lose the server." };
  }

  await vultr(`/instances/${box.id}`, { method: "DELETE" });
  await logAdminEvent("system", "class_server_destroyed", undefined, { id: box.id });
  return { ok: true };
}
