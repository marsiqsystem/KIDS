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
  /** A district's name, e.g. "Howrah": see DISTRICTS. */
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
    district: DISTRICTS.includes(district) ? district : "",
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
 * The district each centre is in.
 *
 * NOT the UID's first digit. That digit was set by hand when the admit cards
 * were numbered and is a zone, not a district: Kolkata is split across 1 and 3,
 * digit 1 also holds Kankinara and one Rishra student, and Rishra is otherwise
 * 5. A student's district is the district of their centre.
 *
 * CTR-01..21 come from the public centre list (src/lib/centres.ts). Centres
 * added since are listed here by hand; a centre added in the console after
 * this shows as "Other" until a line is added for it.
 */
const LATER_CENTRES: Record<string, string> = {
  "CTR-22": "South 24 Parganas", // Bawali
  "CTR-23": "Purba Medinipur", // Chaitanyapur
  "CTR-24": "Paschim Medinipur", // Kharagpur
  "CTR-25": "Kolkata", // Arya Parishad Vidyalaya
  "CTR-26": "Kolkata", // Matiaburj
  "CTR-27": "Howrah", // Sir Syed Ahmed; its schools came from CTR-15 Howrah
};

export const OTHER_DISTRICT = "Other";

/** Every centre code that has a district; any other centre is "Other". */
export const KNOWN_CENTRES: string[] = [
  ...Object.keys(CENTRES).map((k) => `CTR-${k}`),
  ...Object.keys(LATER_CENTRES),
];

/** The district a centre is in ("Kidderpore, Kolkata" → "Kolkata"). */
export function districtOfCentre(centreCode: string): string {
  const c = CENTRES[centreCode.replace(/^CTR-/, "")];
  if (!c) return LATER_CENTRES[centreCode] ?? OTHER_DISTRICT;
  const parts = c.district.split(",").map((s) => s.trim());
  const last = parts[parts.length - 1];
  return /kolkata/i.test(last) ? "Kolkata" : last;
}

/** Every district, A to Z, then Other. */
export const DISTRICTS: string[] = [
  ...new Set([
    ...Object.keys(CENTRES).map((k) => districtOfCentre(`CTR-${k}`)),
    ...Object.values(LATER_CENTRES),
  ]),
]
  .sort((a, b) => a.localeCompare(b))
  .concat(OTHER_DISTRICT);

/** The centre codes in a district, out of those given. */
export function centresInDistrict(district: string, centreCodes: string[]): string[] {
  return centreCodes.filter((c) => districtOfCentre(c) === district);
}
