"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { isAdjustment } from "@/lib/stock-adjustment";
import { Icon } from "@/components/shared/icons";
import type { MovementDest, MovementDir, Provider, StockMovement } from "@/types/domain";

// Global movement ledger (all products) with search and an in/out filter:
// date, item, +/- pill, a details line (provider for IN, room/person +
// receiver for OUT, then note and actor), the resulting on-hand balance, and
// a delete/undo action. Long ledgers render in pages. Private to the
// movements tab - StockView owns the shared delete-confirm modal.

// Desktop: one line per movement. Phone: item + change on top, the rest below.
const GRID = "sm:grid sm:grid-cols-[64px_minmax(0,1.3fr)_96px_minmax(0,1.5fr)_96px_32px] sm:items-center sm:gap-3";
const PAGE = 50;


function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-NZ", { day: "numeric", month: "short" });
}

/** One destination: "Room 12 · Zhenping Shi (4)", or just the free text for a
 *  destination outside the register. `home` is only ever set for the other
 *  building (see buildRoomDestOptions) - this store is Wesley's, so naming it
 *  on every row would be noise, but a Lodge room number would otherwise read
 *  as a Wesley one. */
function destLabel(d: MovementDest): string {
  const parts = [d.room ? `Room ${d.room}` : "", d.home ?? "", d.person].filter(Boolean);
  const where = parts.join(" · ") || "Issued";
  return d.qty ? `${where} (${d.qty})` : where;
}

/** Human line for the "Details" column: provider for IN, rooms/persons + receiver for OUT. */
function detailsFor(m: StockMovement, providerName: (id: string) => string): string {
  if (isAdjustment(m)) return "Adjusted";
  if (m.dir === "in") return m.providerId ? providerName(m.providerId) : "Received";
  const dests = m.dests ?? [];
  const base = dests.length > 0 ? dests.map(destLabel).join(", ") : "Issued";
  return m.receiver ? `${base} → ${m.receiver}` : base;
}

const DIR_FILTERS: { key: "all" | MovementDir; label: string }[] = [
  { key: "all", label: "All" },
  { key: "in", label: "In" },
  { key: "out", label: "Out" },
];

export function MovementLog({
  movements,
  providers,
  summary,
  onDelete,
}: {
  movements: StockMovement[];
  providers: Provider[];
  /** Short totals line shown in the toolbar. */
  summary: string;
  onDelete: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [dir, setDir] = useState<"all" | MovementDir>("all");
  const [shown, setShown] = useState(PAGE);
  const providerName = (id: string) => providers.find((p) => p.id === id)?.name ?? "Unknown provider";

  const q = query.trim().toLowerCase();
  const filtered = movements.filter(
    (m) =>
      (dir === "all" || m.dir === dir) &&
      (!q || `${m.item} ${detailsFor(m, providerName)} ${m.note ?? ""} ${m.by ?? ""}`.toLowerCase().includes(q)),
  );

  return (
    <>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <div className="flex min-w-[200px] flex-1 items-center gap-2 rounded-[11px] border border-line-soft bg-cream-2 px-3 py-2 transition-colors focus-within:border-navy max-sm:min-w-0">
          <Icon name="search" size={16} className="shrink-0 text-ink-faint" />
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setShown(PAGE);
            }}
            placeholder="Search item, room, person…"
            aria-label="Search movements"
            className="min-w-0 flex-1 bg-transparent text-[14px] text-ink outline-none placeholder:text-ink-faint max-sm:text-[16px]"
          />
        </div>
        <div className="flex gap-1 rounded-[11px] border border-line-soft bg-cream-2 p-1">
          {DIR_FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              aria-pressed={dir === f.key}
              onClick={() => {
                setDir(f.key);
                setShown(PAGE);
              }}
              className={cn(
                "cursor-pointer rounded-[8px] px-3 py-[5px] text-[13px] font-semibold transition-colors max-sm:py-2",
                dir === f.key ? "bg-navy text-cream" : "text-ink-soft hover:bg-cream",
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
        <span className="text-[12.5px] text-ink-muted max-sm:w-full">
          {filtered.length} entries · {summary}
        </span>
      </div>

      <div className="mt-3 overflow-hidden rounded-2xl border border-line bg-cream-2">
        <div className={cn("hidden border-b border-line-divider px-5 py-2 text-[11.5px] font-bold uppercase tracking-[.4px] text-ink-faint", GRID)}>
          <div>Date</div>
          <div>Item</div>
          <div>Move</div>
          <div>Details</div>
          <div className="text-right">On hand</div>
          <div />
        </div>

        {filtered.slice(0, shown).map((m) => {
          const extra = [m.note, m.by].filter(Boolean).join(" · ");
          return (
            <div
              key={m.id}
              className={cn(
                "grid grid-cols-[minmax(0,1fr)_auto_32px] items-center gap-x-3 gap-y-[2px] border-b border-line-divider px-5 py-[7px] last:border-b-0 max-sm:px-3 max-sm:py-[10px]",
                GRID,
              )}
            >
              <div className="whitespace-nowrap text-[12.5px] text-ink-muted max-sm:order-4">
                {formatDate(m.date)}
                <span className="sm:hidden"> · {m.afterQty} {m.unit} left</span>
              </div>
              <div className="min-w-0 text-[13.5px] font-semibold leading-snug text-ink max-sm:order-1">{m.item}</div>
              <div className="max-sm:order-2">
                <span
                  className={cn(
                    "whitespace-nowrap rounded-full px-[9px] py-[3px] text-[12px] font-bold",
                    m.dir === "in" ? "bg-sage-tint text-sage" : "bg-rust-tint text-rust",
                  )}
                >
                  {m.dir === "in" ? "+" : "−"}{m.qty} {m.unit}
                </span>
              </div>
              <div className="min-w-0 text-[12.5px] leading-snug text-ink-soft max-sm:order-5 max-sm:col-span-3">
                {detailsFor(m, providerName)}
                {extra && <div className="text-[12px] text-ink-faint sm:truncate" title={extra}>{extra}</div>}
              </div>
              <div className="text-right text-[13.5px] font-semibold text-ink max-sm:hidden">
                {m.afterQty} {m.unit}
              </div>
              <button
                type="button"
                onClick={() => onDelete(m.id)}
                title="Undo / remove"
                aria-label={`Undo movement: ${m.item}`}
                className="flex size-8 cursor-pointer items-center justify-center justify-self-end rounded-[8px] text-ink-faint hover:bg-rust-tint hover:text-rust max-sm:order-3"
              >
                <Icon name="trash" size={15} />
              </button>
            </div>
          );
        })}

        {filtered.length > shown && (
          <button
            type="button"
            onClick={() => setShown((n) => n + PAGE)}
            className="w-full cursor-pointer py-3 text-[13.5px] font-semibold text-navy hover:bg-cream"
          >
            Show {Math.min(PAGE, filtered.length - shown)} more
          </button>
        )}
        {filtered.length === 0 && (
          <div className="px-5 py-[34px] text-center text-[13.5px] text-ink-faint">
            {movements.length === 0 ? "No movements yet. Use Stock in or Stock out to start the log." : "No movements match."}
          </div>
        )}
      </div>
    </>
  );
}
