import { cn } from "@/lib/utils";

// Which of an item's two units the quantity being entered is in (bag / pcs).
export function UnitToggle({
  units,
  value,
  hint,
  onChange,
}: {
  units: string[];
  value: string;
  /** The conversion, e.g. "1 bag = 16 pcs". */
  hint: string;
  onChange: (unit: string) => void;
}) {
  return (
    <div className="flex items-center gap-3">
      <div role="group" aria-label="Count in" className="flex gap-1 rounded-[11px] border border-line-soft bg-cream-2 p-1">
        {units.map((u) => (
          <button
            key={u}
            type="button"
            aria-pressed={u === value}
            onClick={() => onChange(u)}
            className={cn(
              "min-w-[64px] cursor-pointer rounded-[8px] px-3 py-[6px] text-[13.5px] font-semibold transition-colors max-sm:py-2",
              u === value ? "bg-navy text-cream" : "text-ink-soft hover:bg-cream",
            )}
          >
            {u}
          </button>
        ))}
      </div>
      <span className="text-[12.5px] text-ink-muted">{hint}</span>
    </div>
  );
}
