// Main action of a stock tab, pinned above the portal's bottom tab bar on
// phones where a thumb reaches it. Hidden from 640px up, and
// while searching (see StockSearchToolbar) to leave room for results.
export function PhoneActionBar({ children }: { children: React.ReactNode }) {
  return (
    <>
      {/* Keeps the end of the page clear of the pinned bar. */}
      <div className="h-[68px] sm:hidden" />
      <div className="fixed inset-x-0 bottom-[calc(57px+env(safe-area-inset-bottom))] z-[26] border-t border-line bg-cream px-4 py-2 in-data-searching:hidden sm:hidden">
        {children}
      </div>
    </>
  );
}
