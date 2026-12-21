import { cn } from "@/lib/utils";
import type { MovementDir } from "@/types/domain";

/** Stock in, stock out, or setting the balance to a counted number. */
export type RecordMode = MovementDir | "adjust";

const MODES: { key: RecordMode; label: string; on: string }[] = [
  { key: "in", label: "+ Stock in", on: "border-sage bg-sage" },
  { key: "out", label: "− Stock out", on: "border-rust bg-rust" },
  { key: "adjust", label: "Adjust count", on: "border-navy bg-navy" },
];

/** Background of the Save button for each mode, matching its toggle. */
export const RECORD_MODE_BG: Record<RecordMode, string> = { in: "bg-sage", out: "bg-rust", adjust: "bg-navy" };

export function RecordModeToggle({ value, onChange }: { value: RecordMode; onChange: (mode: RecordMode) => void }) {
  return (
    <div className="grid flex-1 grid-cols-3 gap-2">
      {MODES.map((m) => (
        <button
          key={m.key}
          type="button"
          aria-pressed={value === m.key}
          onClick={() => onChange(m.key)}
          className={cn(
            "cursor-pointer rounded-[10px] border py-[10px] text-[14px] font-semibold transition max-sm:text-[13px]",
            value === m.key ? `${m.on} text-cream` : "border-line-soft bg-cream-2 text-ink-soft",
          )}
        >
          {m.label}
        </button>
      ))}
    </div>
  );
}
