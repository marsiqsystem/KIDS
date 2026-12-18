import { CENTRES } from "@/lib/centres";

/**
 * The Students tab's filters, as they travel in the URL.
 *
 * One shape for three readers: the page that lists a slice of the register,
 * the pager that moves through it, and the Excel download that hands the office
 * the whole of the same slice. Keeping them on one parser is what makes "the
 * sheet I downloaded" and "the list I was looking at" the same students.
 *
 * Pure: no database here, so the components can import it.
 */
export interface StudentFilter {
  /** IX | X | XI | XII, or "" for all. */
  cls: string;
  /** The UID's first digit — the district, as the Centres tab defines it. */
  district: string;
  /** CTR-xx, or "". */
  centre: string;
  /** "CTR-xx|SC-yy" — a school is a pair, never a code alone. */
  school: string;
  /** "yes" on the app, "no" not on it, "" either. */
  app: "" | "yes" | "no";
  /** Name, school or UID text. An exact nine-digit UID goes the search path instead. */
  q: string;
}

const CLASSES = new Set(["IX", "X", "XI", "XII"]);

type Params = Record<string, string | string[] | undefined>;

function one(p: Params, k: string): string {
  const v = p[k];
  return (Array.isArray(v) ? v[0] : v ?? "").trim();
}

/** Read the filter from search params. Anything malformed is dropped, not queried. */
export function readStudentFilter(p: Params): StudentFilter {
  const cls = one(p, "sclass");
  const district = one(p, "sdist");
  const centre = one(p, "scentre").toUpperCase();
  const school = one(p, "sschool").toUpperCase();
  const app = one(p, "sapp");
  return {
    cls: CLASSES.has(cls) ? cls : "",
    district: /^\d$/.test(district) ? district : "",
    centre: /^CTR-\d{2}$/.test(centre) ? centre : "",
    school: /^CTR-\d{2}\|SC-\d{2}$/.test(school) ? school : "",
    app: app === "yes" || app === "no" ? app : "",
    q: one(p, "q").slice(0, 80),
  };
}

/** The filter back as a query string, without a leading "&" or "?". */
export function studentFilterQuery(f: StudentFilter): string {
  const u = new URLSearchParams();
  if (f.q) u.set("q", f.q);
  if (f.cls) u.set("sclass", f.cls);
  if (f.district) u.set("sdist", f.district);
  if (f.centre) u.set("scentre", f.centre);
  if (f.school) u.set("sschool", f.school);
  if (f.app) u.set("sapp", f.app);
  return u.toString();
}

export function isFiltered(f: StudentFilter): boolean {
  return Boolean(f.cls || f.district || f.centre || f.school || f.app || f.q);
}

export function isExactUid(q: string): boolean {
  return /^\d{9}$/.test(q.trim());
}

/**
 * The place a centre sits in, from the public centre list ("Kidderpore,
 * Kolkata" → "Kolkata"). Centres added since July are not in that list and
 * give null; their own name stands in for them.
 */
export function placeOfCentre(centreCode: string): string | null {
  const c = CENTRES[centreCode.replace(/^CTR-/, "")];
  if (!c) return null;
  const parts = c.district.split(",").map((s) => s.trim());
  const last = parts[parts.length - 1];
  return /kolkata/i.test(last) ? "Kolkata" : last;
}

/** "District 1 — Kolkata, Howrah": what the office reads in the picker. */
export function districtLabel(digit: string, centres: { centre_code: string; centre_name: string }[]): string {
  const places = [...new Set(centres.map((c) => placeOfCentre(c.centre_code) ?? c.centre_name))];
  const shown = places.slice(0, 3).join(", ") + (places.length > 3 ? ` +${places.length - 3}` : "");
  return `District ${digit}${shown ? ` — ${shown}` : ""}`;
}
