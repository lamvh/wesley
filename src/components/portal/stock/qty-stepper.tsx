import { cn } from "@/lib/utils";

const stepBtn = "size-[30px] shrink-0 cursor-pointer rounded-lg border text-[18px] leading-none max-sm:size-11 max-sm:rounded-[11px]";

// Order-cart quantity control: decrement / typed quantity / increment.
// Empty means none in the cart.
export function QtyStepper({
  qty,
  label,
  onChange,
}: {
  qty: number;
  /** Item name, for screen readers. */
  label: string;
  onChange: (qty: number) => void;
}) {
  return (
    <div className="flex items-center justify-end gap-[6px]">
      <button
        type="button"
        onClick={() => onChange(qty - 1)}
        disabled={qty === 0}
        aria-label={`Remove one: ${label}`}
        className={cn(stepBtn, "border-line-soft bg-cream text-ink-nav disabled:cursor-not-allowed disabled:opacity-40")}
      >
        −
      </button>
      <input
        inputMode="numeric"
        value={qty || ""}
        placeholder="0"
        aria-label={`Order quantity: ${label}`}
        onFocus={(e) => e.target.select()}
        onChange={(e) => onChange(Number(e.target.value.replace(/\D/g, "").slice(0, 5)))}
        className="h-[30px] w-[42px] rounded-lg border border-transparent bg-transparent text-center text-[14.5px] font-bold text-ink outline-none placeholder:text-ink-faint hover:border-line-soft focus:border-navy max-sm:h-11 max-sm:w-[56px] max-sm:border-line-soft max-sm:bg-cream max-sm:text-[16px]"
      />
      <button
        type="button"
        onClick={() => onChange(qty + 1)}
        aria-label={`Add one: ${label}`}
        className={cn(stepBtn, "border-navy/20 bg-navy-tint text-navy")}
      >
        +
      </button>
    </div>
  );
}
