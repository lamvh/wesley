import { cn } from "@/lib/utils";

// A row of quick-pick values under a field (usual receivers, notes, reasons,
// last price). Picking one fills the field; the one already in it is marked.
// Renders nothing when there is nothing to suggest.

export interface Suggestion {
  label: string;
  value: string;
}

export function SuggestionChips({
  items,
  current,
  onPick,
  ariaLabel,
}: {
  items: (Suggestion | string)[];
  /** The field's value, so the matching chip shows as chosen. */
  current?: string;
  onPick: (value: string, index: number) => void;
  ariaLabel: string;
}) {
  if (items.length === 0) return null;
  return (
    <div role="group" aria-label={ariaLabel} className="mt-[6px] flex flex-wrap gap-[6px]">
      {items.map((item, i) => {
        const { label, value } = typeof item === "string" ? { label: item, value: item } : item;
        const chosen = current !== undefined && current.trim().toLowerCase() === value.toLowerCase();
        return (
          <button
            key={`${value}-${i}`}
            type="button"
            aria-pressed={chosen}
            onClick={() => onPick(value, i)}
            className={cn(
              "cursor-pointer rounded-full border px-[10px] py-[3px] text-[12px] font-semibold transition-colors max-sm:py-[6px] max-sm:text-[13px]",
              chosen ? "border-navy bg-navy-tint text-navy" : "border-line-soft bg-cream-2 text-ink-soft hover:border-navy hover:text-navy",
            )}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}
