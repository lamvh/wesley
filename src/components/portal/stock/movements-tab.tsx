"use client";

import { useState } from "react";
import { MovementLog } from "@/components/portal/stock/movement-log";
import { ConfirmDeleteModal } from "@/components/portal/stock/confirm-delete-modal";
import { deleteMovement } from "@/lib/actions/stock";
import type { Provider, StockMovement } from "@/types/domain";

// Stock in/out tab: the movement log at full width with its rolling 7-day
// totals. Recording happens in RecordMovementModal (owned by StockView, opened
// from the page header or any item). Deletes go through the same confirm modal
// StockView uses for products/providers.

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function weekSummary(movements: StockMovement[]): string {
  const cutoff = Date.now() - SEVEN_DAYS_MS;
  const recent = movements.filter((m) => new Date(m.date).getTime() >= cutoff);
  const sum = (dir: StockMovement["dir"]) => recent.filter((m) => m.dir === dir).reduce((a, m) => a + m.qty, 0);
  return `last 7 days +${sum("in")} in, −${sum("out")} out`;
}

export function MovementsTab({ movements, providers }: { movements: StockMovement[]; providers: Provider[] }) {
  const [confirmDelete, setConfirmDelete] = useState<{ label: string; onConfirm: () => void } | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  function requestDelete(movement: StockMovement) {
    setConfirmError(null);
    setConfirmDelete({
      label: `${movement.item} movement`,
      onConfirm: async () => {
        const fd = new FormData();
        fd.set("id", movement.id);
        try {
          await deleteMovement(fd);
          setConfirmDelete(null);
          setConfirmError(null);
        } catch (e) {
          setConfirmError(e instanceof Error ? e.message : String(e));
        }
      },
    });
  }

  function onDelete(id: string) {
    const movement = movements.find((m) => m.id === id);
    if (movement) requestDelete(movement);
  }

  return (
    <>
      <MovementLog movements={movements} providers={providers} summary={weekSummary(movements)} onDelete={onDelete} />

      <ConfirmDeleteModal
        open={confirmDelete !== null}
        label={confirmDelete?.label ?? ""}
        body="This reverses the on-hand quantity change from this movement."
        error={confirmError ?? undefined}
        onCancel={() => {
          setConfirmDelete(null);
          setConfirmError(null);
        }}
        onConfirm={confirmDelete?.onConfirm ?? (() => {})}
      />
    </>
  );
}
