"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { RosterImportPreview } from "@/components/portal/roster/roster-import-preview";
import { applyRosterImport, readRosterImages } from "@/lib/actions/roster-import";
import { ROSTER_IMAGE_LIMIT } from "@/lib/roster-image-extract";
import type { RosterImportPlan } from "@/lib/roster-import";

interface RosterImportModalProps {
  open: boolean;
  /** Monday of the week the import writes to - always the week on screen, never
   *  a date read off the photo: the printed sheet's title carries no year, so
   *  trusting it would let one misread digit fill the wrong week. */
  weekStartISO: string;
  weekTitle: string;
  onClose: () => void;
  /** Hands back what was written so the caller can fold it into the grid it
   *  already holds - the roster's `grid` is seeded client state that a
   *  router.refresh() would not re-seed (the view only remounts on a week
   *  change), so the import has to report its rows, not just its count. */
  onApplied: (message: string, applied: RosterImportApplied) => void;
}

export interface RosterImportApplied {
  rows: RosterImportPlan["rows"];
  onCall: RosterImportPlan["onCall"];
  replace: boolean;
}

type Phase = "pick" | "reading" | "preview" | "writing";

const btnCls =
  "h-auto rounded-[11px] border-line-soft bg-cream-2 px-[15px] py-[9px] text-[14px] font-semibold text-ink-nav hover:bg-cream";

// Upload photos of the printed roster sheet → Claude reads them → you check the
// read-back → it is written. The check step is the whole point; see
// lib/actions/roster-import.ts.
export function RosterImportModal({
  open,
  weekStartISO,
  weekTitle,
  onClose,
  onApplied,
}: RosterImportModalProps) {
  const [phase, setPhase] = useState<Phase>("pick");
  const [files, setFiles] = useState<File[]>([]);
  const [plan, setPlan] = useState<RosterImportPlan | null>(null);
  const [weekLabel, setWeekLabel] = useState("");
  const [error, setError] = useState("");
  const [replace, setReplace] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  if (!open) return null;

  const reset = () => {
    setPhase("pick");
    setFiles([]);
    setPlan(null);
    setWeekLabel("");
    setError("");
    setReplace(false);
  };

  const close = () => {
    reset();
    onClose();
  };

  const read = async () => {
    setError("");
    setPhase("reading");
    const fd = new FormData();
    fd.set("weekStart", weekStartISO);
    for (const f of files) fd.append("images", f);
    const res = await readRosterImages(fd);
    if (!res.ok) {
      setError(res.message);
      setPhase("pick");
      return;
    }
    setPlan(res.plan);
    setWeekLabel(res.weekLabel);
    setPhase("preview");
  };

  const apply = async () => {
    if (!plan) return;
    setError("");
    setPhase("writing");
    const res = await applyRosterImport({
      weekStart: weekStartISO,
      rows: plan.rows.map((r) => ({
        staffId: r.staffId,
        dateISO: r.dateISO,
        shiftId: r.shiftId,
        note: r.note,
      })),
      onCall: plan.onCall.map((o) => ({ staffId: o.staffId, dateISO: o.dateISO })),
      replace,
    });
    if (!res.ok) {
      setError(res.message);
      setPhase("preview");
      return;
    }
    onApplied(
      `Đã ghi ${res.shifts} ca + ${res.onCallDays} ngày on-call từ ảnh${
        res.replaced ? " (đã xoá ca cũ của tuần)" : ""
      }.`,
      { rows: plan.rows, onCall: plan.onCall, replace },
    );
    reset();
  };

  const busy = phase === "reading" || phase === "writing";

  return (
    <div
      onClick={busy ? undefined : close}
      className="fixed inset-0 z-[210] flex items-center justify-center bg-navy-deep/50 p-6 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90vh] w-[900px] max-w-full flex-col overflow-hidden rounded-[18px] border border-line-soft bg-cream shadow-[0_30px_80px_-20px_rgba(20,24,40,0.5)]"
      >
        <div className="flex items-start justify-between border-b border-line px-[26px] py-[20px]">
          <div>
            <h3 className="font-serif text-[24px] font-semibold text-ink">Nhập roster từ ảnh</h3>
            <p className="mt-[5px] text-[13.5px] text-ink-faint">
              Ghi vào tuần đang xem: <span className="font-semibold text-ink-nav">{weekTitle}</span>
              {weekLabel && (
                <>
                  {" · "}bảng trong ảnh ghi{" "}
                  <span className="font-semibold text-ink-nav">{weekLabel}</span>
                </>
              )}
            </p>
          </div>
          <button
            type="button"
            aria-label="Đóng"
            onClick={close}
            disabled={busy}
            className="cursor-pointer text-[26px] leading-none text-ink-faint disabled:opacity-40"
          >
            ×
          </button>
        </div>

        <div className="flex flex-col gap-[16px] overflow-auto px-[26px] py-[20px]">
          {phase === "pick" || phase === "reading" ? (
            <>
              <input
                ref={inputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                multiple
                disabled={busy}
                onChange={(e) => setFiles([...(e.target.files ?? [])])}
                className="block w-full cursor-pointer rounded-[11px] border border-dashed border-line px-[14px] py-[18px] text-[13.5px] text-ink-muted file:mr-3 file:cursor-pointer file:rounded-[8px] file:border-0 file:bg-navy file:px-3 file:py-2 file:text-[13px] file:font-semibold file:text-cream"
              />
              <p className="text-[12.5px] text-ink-faint">
                Chụp/screenshot bảng roster — tối đa {ROSTER_IMAGE_LIMIT} ảnh, mỗi ảnh dưới 5MB.
                Chụp rõ cột tên và 7 cột ngày; cắt ảnh theo từng khối (Nurse / HCA / 2nd staff /
                Kitchen) cho dễ đọc. Ảnh chưa được ghi gì cả — bạn xem lại kết quả trước khi ghi.
              </p>
              {files.length > 0 && (
                <ul className="flex flex-col gap-[3px] text-[12.5px] text-ink-muted">
                  {files.map((f) => (
                    <li key={f.name}>
                      {f.name} · {(f.size / 1024 / 1024).toFixed(1)}MB
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            plan && <RosterImportPreview plan={plan} />
          )}

          {error && (
            <p role="alert" className="text-[13px] font-medium text-[#a3402c]">
              {error}
            </p>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-line px-[26px] py-[16px]">
          <div className="text-[13px] text-ink-muted">
            {phase === "reading" && "Claude đang đọc ảnh…"}
            {phase === "writing" && "Đang ghi…"}
            {phase === "preview" && plan && (
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={replace}
                  onChange={(e) => setReplace(e.target.checked)}
                  className="size-[15px] accent-navy"
                />
                Xoá hết ca + on-call của tuần này trước khi ghi
              </label>
            )}
          </div>
          <div className="flex items-center gap-[10px]">
            <Button variant="outline" onClick={close} disabled={busy} className={btnCls}>
              Huỷ
            </Button>
            {phase === "preview" && plan ? (
              <Button
                onClick={apply}
                disabled={plan.rows.length === 0}
                className="h-auto rounded-[11px] bg-navy px-4 py-[9px] text-[14px] font-semibold text-cream hover:bg-navy/90"
              >
                Ghi {plan.rows.length} ca + {plan.onCall.length} on-call
              </Button>
            ) : (
              <Button
                onClick={read}
                disabled={busy || files.length === 0}
                className="h-auto rounded-[11px] bg-navy px-4 py-[9px] text-[14px] font-semibold text-cream hover:bg-navy/90"
              >
                {phase === "reading" ? "Đang đọc…" : "Đọc ảnh"}
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
