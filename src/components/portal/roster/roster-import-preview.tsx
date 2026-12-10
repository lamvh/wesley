"use client";

import type { RosterImportPlan } from "@/lib/roster-import";
import { ROSTER_IMPORT_DAYS } from "@/lib/roster-import";

interface RosterImportPreviewProps {
  plan: RosterImportPlan;
}

/** What Claude read, laid out the way the sheet is: one row per staff member,
 *  seven day columns. Deliberately not the printed sheet's own layout - the
 *  point of this table is to be *compared* against the photo, so it lists only
 *  what will actually be written, and nothing it could not place. */
export function RosterImportPreview({ plan }: RosterImportPreviewProps) {
  // Rows arrive in reading order; group them per person, keeping that order so
  // the preview reads top-to-bottom like the sheet did.
  const byStaff = new Map<string, { label: string; byDay: Map<string, string[]> }>();
  for (const r of plan.rows) {
    const entry = byStaff.get(r.staffId) ?? { label: r.staffLabel, byDay: new Map() };
    const cell = entry.byDay.get(r.day) ?? [];
    cell.push(r.note ? `${r.shiftLabel} · ${r.note}` : r.shiftLabel);
    entry.byDay.set(r.day, cell);
    byStaff.set(r.staffId, entry);
  }

  const onCallByDay = new Map(plan.onCall.map((o) => [o.day, o.staffLabel]));

  return (
    <div className="flex flex-col gap-[14px]">
      <div className="max-h-[46vh] overflow-auto rounded-[12px] border border-line-soft">
        <table className="w-full border-collapse text-[12.5px]">
          <thead className="sticky top-0 z-10 bg-cream-2">
            <tr>
              <th className="border-b border-line px-[10px] py-2 text-left font-bold text-ink-nav">
                Nhân viên
              </th>
              {ROSTER_IMPORT_DAYS.map((d) => (
                <th
                  key={d}
                  className="border-b border-l border-line px-[10px] py-2 text-left font-bold text-ink-nav"
                >
                  {d}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {onCallByDay.size > 0 && (
              <tr className="bg-cream-2/60">
                <td className="border-b border-line-soft px-[10px] py-[7px] font-semibold text-ink-nav">
                  On call
                </td>
                {ROSTER_IMPORT_DAYS.map((d) => (
                  <td
                    key={d}
                    className="border-b border-l border-line-soft px-[10px] py-[7px] text-ink"
                  >
                    {onCallByDay.get(d) ?? ""}
                  </td>
                ))}
              </tr>
            )}
            {[...byStaff.values()].map((s) => (
              <tr key={s.label}>
                <td className="border-b border-line-soft px-[10px] py-[7px] font-medium text-ink">
                  {s.label}
                </td>
                {ROSTER_IMPORT_DAYS.map((d) => (
                  <td
                    key={d}
                    className="border-b border-l border-line-soft px-[10px] py-[7px] align-top text-ink-muted"
                  >
                    {(s.byDay.get(d) ?? []).map((line) => (
                      <div key={line}>{line}</div>
                    ))}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {plan.issues.length > 0 && (
        <div className="rounded-[12px] border border-[#c9553d]/35 bg-[#c9553d]/8 px-[14px] py-[11px]">
          <p className="text-[13px] font-bold text-[#a3402c]">
            {plan.issues.length} thứ không khớp — sẽ KHÔNG được ghi, bạn điền tay trên lưới:
          </p>
          <ul className="mt-[6px] flex flex-col gap-[3px] text-[12.5px] text-[#a3402c]">
            {plan.issues.map((i) => (
              <li key={`${i.kind}-${i.text}-${i.reason}`}>
                {i.kind === "staff" ? "Nhân viên" : "Ca"} “{i.text}”
                {i.reason === "ambiguous" ? " — trùng nhiều dòng" : " — không có trong hệ thống"} (
                {i.day} · {i.context})
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
