import { cn } from "@/lib/utils";

// Sticky Save / "Save & next item" bar of the stock in/out window. Save comes
// first in the markup so Enter triggers it, not "Save & next". Each button
// tells the window which one was used before the form submits.
export function RecordMovementFooter({
  disabled,
  pending,
  saveLabel,
  saveBg,
  onChoose,
}: {
  disabled: boolean;
  pending: boolean;
  saveLabel: string;
  saveBg: string;
  /** true = keep the window open for the next item. */
  onChoose: (again: boolean) => void;
}) {
  return (
    <div className="sticky bottom-0 -mx-5 -mb-5 flex flex-row-reverse gap-2 border-t border-line bg-cream px-5 py-3 max-sm:-mx-4 max-sm:-mb-4 max-sm:px-4 max-sm:pb-[max(12px,env(safe-area-inset-bottom))]">
      <button
        type="submit"
        disabled={disabled}
        onClick={() => onChoose(false)}
        className={cn(
          "flex-1 cursor-pointer rounded-[11px] py-3 text-[14.5px] font-semibold text-cream transition disabled:cursor-not-allowed disabled:opacity-50",
          saveBg,
        )}
      >
        {pending ? "Saving…" : saveLabel}
      </button>
      <button
        type="submit"
        disabled={disabled}
        onClick={() => onChoose(true)}
        className="flex-1 cursor-pointer rounded-[11px] border border-line-soft bg-cream-2 py-3 text-[14.5px] font-semibold text-navy disabled:cursor-not-allowed disabled:opacity-50"
      >
        Save & next item
      </button>
    </div>
  );
}
