"use client";

import { useState, useTransition } from "react";
import { Icon } from "@/components/shared/icons";
import { addUnit, deleteUnit, renameUnit, type UnitResult } from "@/lib/actions/stock-units";

// Manage the units stock items are counted in: add, rename, remove. Renaming
// to an existing unit merges them (how duplicates like pack/package get
// tidied). A unit still in use can't be removed, only renamed.

const inputCls =
  "min-w-0 flex-1 rounded-[10px] border border-input bg-cream-2 px-3 py-2 text-[14px] text-ink outline-none focus:border-navy max-sm:text-[16px]";
const iconBtn =
  "flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-[8px] border disabled:cursor-not-allowed disabled:opacity-35 max-sm:size-10";

export function UnitsModal({
  units,
  usage,
  onRenamed,
  onClose,
}: {
  units: string[];
  /** Number of items (both stores) per unit name. */
  usage: Record<string, number>;
  onRenamed?: (from: string, to: string) => void;
  onClose: () => void;
}) {
  const [newName, setNewName] = useState("");
  const [editing, setEditing] = useState<{ from: string; name: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function run(job: () => Promise<UnitResult>, done: (result: UnitResult) => void) {
    setError(null);
    startTransition(async () => {
      try {
        const result = await job();
        if (result.error) setError(result.error);
        else done(result);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    });
  }

  const editName = editing?.name.trim() ?? "";
  const mergeInto = editing && units.find((u) => u !== editing.from && u.toLowerCase() === editName.toLowerCase());

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[208] flex items-center justify-center bg-navy-deep/50 p-6 backdrop-blur-sm max-sm:items-end max-sm:p-0"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Manage units"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88dvh] w-[440px] max-w-full flex-col rounded-[18px] border border-line-soft bg-cream max-sm:w-full max-sm:rounded-b-none"
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-3">
          <h3 className="font-serif text-[20px] font-semibold text-ink">Units</h3>
          <button type="button" onClick={onClose} aria-label="Close units" className="cursor-pointer text-[26px] leading-none text-ink-faint">
            ×
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            run(() => addUnit(newName), () => setNewName(""));
          }}
          className="flex gap-2 px-5 pt-4"
        >
          <input value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={30} placeholder="New unit, e.g. sachet" aria-label="New unit" className={inputCls} />
          <button
            type="submit"
            disabled={pending || !newName.trim()}
            className="cursor-pointer rounded-[10px] bg-navy px-4 text-[13.5px] font-semibold text-cream disabled:cursor-not-allowed disabled:opacity-50"
          >
            Add
          </button>
        </form>
        {error && (
          <p role="alert" className="mx-5 mt-3 rounded-[10px] border border-high/30 bg-high-tint px-3 py-2 text-[13px] font-medium text-high">
            {error}
          </p>
        )}

        <ul className="mt-3 overflow-y-auto border-t border-line-divider pb-2">
          {units.map((unit) => {
            const count = usage[unit] ?? 0;
            if (editing?.from === unit) {
              return (
                <li key={unit} className="border-b border-line-divider px-5 py-2">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      run(
                        () => renameUnit(unit, editName),
                        (result) => {
                          setEditing(null);
                          onRenamed?.(unit, result.name ?? editName);
                        },
                      );
                    }}
                    className="flex items-center gap-2"
                  >
                    <input
                      autoFocus
                      value={editing.name}
                      maxLength={30}
                      onChange={(e) => setEditing({ from: unit, name: e.target.value })}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") setEditing(null);
                      }}
                      aria-label={`Rename ${unit}`}
                      className={inputCls}
                    />
                    <button
                      type="submit"
                      disabled={pending || !editName || editName === unit}
                      className="cursor-pointer rounded-[10px] bg-navy px-3 py-2 text-[13px] font-semibold text-cream disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {mergeInto ? "Merge" : "Save"}
                    </button>
                    <button type="button" onClick={() => setEditing(null)} className="cursor-pointer text-[13px] font-semibold text-ink-muted">
                      Cancel
                    </button>
                  </form>
                  {mergeInto && (
                    <p className="mt-1 text-[12.5px] text-amber">
                      {`"${mergeInto}" already exists: ${count} item${count === 1 ? "" : "s"} will move to it and "${unit}" is removed.`}
                    </p>
                  )}
                </li>
              );
            }
            return (
              <li key={unit} className="flex items-center gap-2 border-b border-line-divider px-5 py-[6px]">
                <span className="min-w-0 flex-1 truncate text-[14px] font-semibold text-ink">{unit}</span>
                <span className="text-[12.5px] text-ink-faint">{count ? `${count} item${count === 1 ? "" : "s"}` : "not used"}</span>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => {
                    setError(null);
                    setEditing({ from: unit, name: unit });
                  }}
                  aria-label={`Rename unit ${unit}`}
                  className={`${iconBtn} border-line-soft bg-cream-2 text-navy`}
                >
                  <Icon name="edit" size={14} />
                </button>
                <button
                  type="button"
                  disabled={pending || count > 0}
                  onClick={() => run(() => deleteUnit(unit), () => {})}
                  title={count > 0 ? "In use: rename it to another unit instead" : "Remove"}
                  aria-label={`Remove unit ${unit}`}
                  className={`${iconBtn} border-rust/25 bg-rust-tint text-rust`}
                >
                  <Icon name="trash" size={14} />
                </button>
              </li>
            );
          })}
          {units.length === 0 && <li className="px-5 py-6 text-center text-[13.5px] text-ink-faint">No units yet.</li>}
        </ul>
      </div>
    </div>
  );
}
