import ExcelJS from "exceljs";
import { currentStaff } from "@/lib/admin/session";
import { exportStudents, type StudentExportRow } from "@/lib/admin/students";
import { placeOfCentre, readStudentFilter, type StudentFilter } from "@/lib/admin/student-filter";
import { istStamp } from "@/lib/admin/csv";

export const dynamic = "force-dynamic";

const CLASS_ORDER = ["IX", "X", "XI", "XII"];

/**
 * The Students tab's list as an Excel workbook: every student matching the
 * filters on screen, not only the page of 100 being shown.
 *
 * Two sheets. "Students" is one row per child, ordered centre → school → class
 * → name, with an autofilter so the office can narrow it further in Excel.
 * "By school" counts the same rows per school and class, with how many are on
 * the app — the school report the office could not get before (18 Dec 2026).
 *
 * Personal data (names, dates of birth, family mobiles): admin-only, never
 * cached, and never to be committed or put near the public repository.
 */
export async function GET(req: Request) {
  const staff = await currentStaff();
  if (!staff || staff.role !== "admin" || staff.must_change) {
    return new Response("Not signed in as an admin.", { status: 403 });
  }

  const params = Object.fromEntries(new URL(req.url).searchParams);
  const filter = readStudentFilter(params);
  const rows = await exportStudents(filter);

  const book = new ExcelJS.Workbook();
  book.creator = "KIDS control centre";
  book.created = new Date();

  studentsSheet(book, rows);
  bySchoolSheet(book, rows);
  aboutSheet(book, filter, rows.length);

  const buffer = await book.xlsx.writeBuffer();
  return new Response(buffer as ArrayBuffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${fileName(filter)}"`,
      "Cache-Control": "no-store",
    },
  });
}

function appState(r: StudentExportRow): string {
  if (!r.claimed) return "Not on the app";
  if (r.locked_out) return "Locked out";
  if (r.must_change) return "Password issued";
  return "On the app";
}

function studentsSheet(book: ExcelJS.Workbook, rows: StudentExportRow[]) {
  const sheet = book.addWorksheet("Students", { views: [{ state: "frozen", ySplit: 1 }] });
  sheet.columns = [
    { header: "#", key: "n", width: 6 },
    { header: "User ID", key: "uid", width: 12 },
    { header: "Name", key: "name", width: 30 },
    { header: "Class", key: "class", width: 7 },
    { header: "Stream", key: "stream", width: 11 },
    { header: "Medium", key: "medium", width: 10 },
    { header: "Date of birth", key: "dob", width: 13 },
    { header: "Father / guardian", key: "guardian", width: 26 },
    { header: "Family mobile", key: "phone", width: 14 },
    { header: "School", key: "school", width: 44 },
    { header: "School code", key: "school_code", width: 11 },
    { header: "Centre", key: "centre_code", width: 9 },
    { header: "Centre name", key: "centre_name", width: 40 },
    { header: "District", key: "district", width: 22 },
    { header: "App", key: "app", width: 16 },
    { header: "Batches", key: "batches", width: 24 },
  ];
  rows.forEach((r, i) =>
    sheet.addRow({
      n: i + 1,
      uid: r.uid,
      name: r.name,
      class: r.class,
      stream: r.stream ?? "",
      medium: r.medium ?? "",
      dob: r.dob ?? "",
      guardian: r.guardian_name ?? "",
      phone: r.phone ?? "",
      school: r.school_name,
      school_code: r.school_code,
      centre_code: r.centre_code,
      centre_name: r.centre_name,
      district: `${r.uid.charAt(0)} · ${placeOfCentre(r.centre_code) ?? r.centre_name}`,
      app: appState(r),
      batches: r.batches ?? "",
    }),
  );
  // UIDs and mobiles are text: as numbers Excel would drop nothing today, but
  // would print 10-digit mobiles in scientific notation on a narrow column.
  sheet.getColumn("uid").numFmt = "@";
  sheet.getColumn("phone").numFmt = "@";
  sheet.getRow(1).font = { bold: true };
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: sheet.columns.length } };
}

function bySchoolSheet(book: ExcelJS.Workbook, rows: StudentExportRow[]) {
  const sheet = book.addWorksheet("By school", { views: [{ state: "frozen", ySplit: 1 }] });
  sheet.columns = [
    { header: "Centre", key: "centre", width: 9 },
    { header: "School code", key: "code", width: 11 },
    { header: "School", key: "school", width: 46 },
    ...CLASS_ORDER.map((c) => ({ header: c, key: c, width: 7 })),
    { header: "Total", key: "total", width: 8 },
    { header: "On the app", key: "app", width: 11 },
    { header: "Not on the app", key: "notApp", width: 14 },
  ];

  const by = new Map<string, { centre: string; code: string; school: string; counts: Record<string, number>; app: number }>();
  for (const r of rows) {
    const k = `${r.centre_code}|${r.school_code}`;
    let e = by.get(k);
    if (!e) {
      e = { centre: r.centre_code, code: r.school_code, school: r.school_name, counts: {}, app: 0 };
      by.set(k, e);
    }
    e.counts[r.class] = (e.counts[r.class] ?? 0) + 1;
    if (r.claimed) e.app += 1;
  }

  const totals: Record<string, number> = {};
  let all = 0;
  let app = 0;
  for (const e of by.values()) {
    const total = CLASS_ORDER.reduce((s, c) => s + (e.counts[c] ?? 0), 0);
    sheet.addRow({
      centre: e.centre,
      code: e.code,
      school: e.school,
      ...Object.fromEntries(CLASS_ORDER.map((c) => [c, e.counts[c] ?? 0])),
      total,
      app: e.app,
      notApp: total - e.app,
    });
    for (const c of CLASS_ORDER) totals[c] = (totals[c] ?? 0) + (e.counts[c] ?? 0);
    all += total;
    app += e.app;
  }
  const last = sheet.addRow({
    centre: "",
    code: "",
    school: `Total — ${by.size} ${by.size === 1 ? "school" : "schools"}`,
    ...Object.fromEntries(CLASS_ORDER.map((c) => [c, totals[c] ?? 0])),
    total: all,
    app,
    notApp: all - app,
  });
  last.font = { bold: true };
  sheet.getRow(1).font = { bold: true };
}

function aboutSheet(book: ExcelJS.Workbook, f: StudentFilter, count: number) {
  const sheet = book.addWorksheet("About this file");
  sheet.getColumn(1).width = 22;
  sheet.getColumn(2).width = 60;
  const lines: [string, string][] = [
    ["Made", istStamp(new Date())],
    ["Students", String(count)],
    ["Class", f.cls || "All"],
    ["District (UID first digit)", f.district || "All"],
    ["Centre", f.centre || "All"],
    ["School", f.school ? f.school.replace("|", " ") : "All"],
    ["App", f.app === "yes" ? "On the app" : f.app === "no" ? "Not on the app" : "Everyone"],
    ["Name or school contains", f.q || "—"],
    ["", ""],
    ["Note", "Personal data: names, dates of birth and family mobiles. Do not forward or post it."],
  ];
  lines.forEach((l) => sheet.addRow(l));
  sheet.getColumn(1).font = { bold: true };
}

function fileName(f: StudentFilter): string {
  const bits = ["kids-students"];
  if (f.cls) bits.push(`class-${f.cls}`);
  if (f.district) bits.push(`district-${f.district}`);
  if (f.centre) bits.push(f.centre);
  if (f.school) bits.push(f.school.replace("|", "-"));
  if (f.app) bits.push(f.app === "yes" ? "on-app" : "not-on-app");
  bits.push(new Date().toISOString().slice(0, 10));
  return `${bits.join("-")}.xlsx`.replace(/[^A-Za-z0-9.-]/g, "");
}
