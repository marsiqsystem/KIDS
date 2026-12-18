"use client";

import { useRef, useState } from "react";
import { Download, X } from "lucide-react";
import type { School } from "@/lib/app/registrations";
import type { StudentFilter } from "@/lib/admin/student-filter";
import { EXPORT_LINK } from "./ui";

export interface DistrictOption {
  digit: string;
  label: string;
  /** The centre codes whose UIDs start with this digit. */
  centres: string[];
}

/**
 * The Students tab's filters: class, district, centre, school, on the app.
 *
 * A plain GET form, so the filter lives in the URL — Back works, and a filtered
 * list can be sent to a colleague as a link. Changing a picker submits at once;
 * the button is only there for the text box and for a browser without script.
 *
 * The school picker narrows to the chosen centre (or district), because 121
 * schools in one list is the reason the office could not find theirs.
 *
 * "Download Excel" takes the same query, so the sheet is exactly this list —
 * every page of it, not the 100 on screen.
 */
export default function StudentFilters({
  filter,
  total,
  schools,
  districts,
  exportQuery,
}: {
  filter: StudentFilter;
  total: number;
  schools: School[];
  districts: DistrictOption[];
  exportQuery: string;
}) {
  const form = useRef<HTMLFormElement>(null);
  const [district, setDistrict] = useState(filter.district);
  const [centre, setCentre] = useState(filter.centre);

  const inDistrict = (code: string) =>
    !district || (districts.find((d) => d.digit === district)?.centres.includes(code) ?? false);

  const centres = [...new Map(schools.map((s) => [s.centre_code, s.centre_name])).entries()]
    .filter(([code]) => inDistrict(code))
    .sort(([a], [b]) => a.localeCompare(b));
  const schoolChoices = schools
    .filter((s) => (centre ? s.centre_code === centre : inDistrict(s.centre_code)))
    .sort((a, b) => a.school_name.localeCompare(b.school_name));

  const submit = () => form.current?.requestSubmit();
  const any = Boolean(filter.cls || filter.district || filter.centre || filter.school || filter.app || filter.q);
  const sel =
    "h-9 rounded-[8px] border border-[#F2E9DA] bg-white px-2 text-[13px] text-[#4A3A3C] focus:border-[#7B1E2B] focus:outline-none";

  return (
    <form
      ref={form}
      method="get"
      action="/admin"
      className="space-y-3 rounded-[12px] border border-[#F2E9DA] bg-white p-4"
    >
      <input type="hidden" name="tab" value="students" />
      <div className="flex flex-wrap items-end gap-2.5">
        <label className="flex flex-col gap-1 text-[11.5px] font-semibold text-[#6B5B5D]">
          Class
          <select name="sclass" defaultValue={filter.cls} onChange={submit} className={sel}>
            <option value="">All classes</option>
            <option value="IX">IX</option>
            <option value="X">X</option>
            <option value="XI">XI</option>
            <option value="XII">XII</option>
          </select>
        </label>

        <label className="flex flex-col gap-1 text-[11.5px] font-semibold text-[#6B5B5D]">
          District
          <select
            name="sdist"
            value={district}
            onChange={(e) => {
              setDistrict(e.target.value);
              setCentre("");
              // The centre and school chosen before may lie outside it.
              const f = form.current;
              if (f) {
                (f.elements.namedItem("scentre") as HTMLSelectElement).value = "";
                (f.elements.namedItem("sschool") as HTMLSelectElement).value = "";
              }
              queueMicrotask(submit);
            }}
            className={`${sel} max-w-[240px]`}
          >
            <option value="">All districts</option>
            {districts.map((d) => (
              <option key={d.digit} value={d.digit}>
                {d.label}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 text-[11.5px] font-semibold text-[#6B5B5D]">
          Centre
          <select
            name="scentre"
            value={centre}
            onChange={(e) => {
              setCentre(e.target.value);
              const f = form.current;
              if (f) (f.elements.namedItem("sschool") as HTMLSelectElement).value = "";
              queueMicrotask(submit);
            }}
            className={`${sel} max-w-[260px]`}
          >
            <option value="">All centres</option>
            {centres.map(([code, name]) => (
              <option key={code} value={code}>
                {code} · {name}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 text-[11.5px] font-semibold text-[#6B5B5D]">
          School
          <select name="sschool" defaultValue={filter.school} onChange={submit} className={`${sel} max-w-[320px]`}>
            <option value="">All schools</option>
            {schoolChoices.map((s) => (
              <option key={`${s.centre_code}|${s.school_code}`} value={`${s.centre_code}|${s.school_code}`}>
                {s.school_name} ({s.centre_code} {s.school_code})
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 text-[11.5px] font-semibold text-[#6B5B5D]">
          App
          <select name="sapp" defaultValue={filter.app} onChange={submit} className={sel}>
            <option value="">Everyone</option>
            <option value="yes">On the app</option>
            <option value="no">Not on the app</option>
          </select>
        </label>

        <label className="flex flex-col gap-1 text-[11.5px] font-semibold text-[#6B5B5D]">
          Name or school
          <input
            name="q"
            defaultValue={filter.q}
            placeholder="Type, then Enter"
            className={`${sel} w-[170px]`}
          />
        </label>

        <button
          type="submit"
          className="h-9 rounded-[8px] bg-[#7B1E2B] px-3.5 text-[13px] font-semibold text-white hover:bg-[#5E1621]"
        >
          Show
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3 border-t border-[#F2E9DA] pt-3">
        <p className="text-sm text-[#6B5B5D]">
          <b className="text-[#2A1E20]">{total.toLocaleString("en-IN")}</b>{" "}
          {total === 1 ? "student matches" : "students match"}
          {any ? " these filters." : " — the whole register."}
        </p>
        {any ? (
          <a href="/admin?tab=students" className="inline-flex items-center gap-1 text-xs text-[#7B1E2B] hover:underline">
            <X size={13} aria-hidden /> Clear filters
          </a>
        ) : null}
        <div className="flex-1" />
        {total > 0 ? (
          <a href={`/admin/export/students${exportQuery ? `?${exportQuery}` : ""}`} className={EXPORT_LINK}>
            <Download size={14} aria-hidden /> Download Excel ({total.toLocaleString("en-IN")})
          </a>
        ) : null}
      </div>
    </form>
  );
}
