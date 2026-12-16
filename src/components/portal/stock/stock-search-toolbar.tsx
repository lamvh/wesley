"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/shared/icons";

// Search box plus a tab's filters. On phones and tablets it sticks to the top
// of the screen (over the portal header, to leave room for results), jumps
// there on focus, and returns to the first result whenever the search changes.
// Typing is debounced: the list filters once the user pauses.

//
// An open phone keyboard leaves room for only a few rows, so while the box has
// focus <html data-searching> hides the filters here, PhoneActionBar and the
// portal tab bar.

const DEBOUNCE_MS = 200;
// Bars return a moment after focus leaves: coming back at once would shift the
// list under the finger and the tap that took the focus would miss its button.
const RESTORE_MS = 300;

export function StockSearchToolbar({
  onChange,
  placeholder,
  label,
  children,
}: {
  /** Called with the new search once typing pauses. */
  onChange: (query: string) => void;
  placeholder: string;
  label: string;
  /** Filters and counts, beside the box (wrapping below it on phones). */
  children?: React.ReactNode;
}) {
  const top = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const restore = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      clearTimeout(restore.current);
      delete document.documentElement.dataset.searching;
    },
    [],
  );

  function setSearching(on: boolean) {
    clearTimeout(restore.current);
    if (on) document.documentElement.dataset.searching = "";
    else
      restore.current = setTimeout(() => {
        // The returning filters would cover the first result; someone already
        // further down the list keeps their place.
        const offset = top.current?.getBoundingClientRect().top ?? 0;
        delete document.documentElement.dataset.searching;
        if (offset <= 0 && offset > -60) showResults();
      }, RESTORE_MS);
  }

  function search(next: string, delay: number) {
    setText(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      onChange(next);
      showResults();
    }, delay);
  }

  function showResults() {
    if (!window.matchMedia("(max-width: 860px)").matches) return;
    requestAnimationFrame(() => top.current?.scrollIntoView({ block: "start" }));
  }

  return (
    <>
      {/* The bar itself can't be scrolled to once stuck, so this marks its place. */}
      <div ref={top} className="mt-3" />
      <div className="flex flex-wrap items-center gap-2 max-[860px]:sticky max-[860px]:top-0 max-[860px]:z-[25] max-[860px]:-mx-4 max-[860px]:border-b max-[860px]:border-line max-[860px]:bg-cream max-[860px]:px-4 max-[860px]:pb-2 max-[860px]:pt-[max(8px,env(safe-area-inset-top))]">
        <div className="flex min-w-[200px] flex-1 items-center gap-2 rounded-[11px] border border-line-soft bg-cream-2 px-3 py-2 transition-colors focus-within:border-navy max-sm:min-w-0 max-sm:py-0 max-sm:pr-0">
          <Icon name="search" size={16} className="shrink-0 text-ink-faint" />
          <input
            ref={input}
            value={text}
            onFocus={() => {
              setSearching(true);
              showResults();
            }}
            onBlur={() => setSearching(false)}
            onChange={(e) => search(e.target.value, DEBOUNCE_MS)}
            // The phone keyboard's Search key just puts the keyboard away.
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
            }}
            enterKeyHint="search"
            autoComplete="off"
            placeholder={placeholder}
            aria-label={label}
            className="min-w-0 flex-1 bg-transparent text-[14px] text-ink outline-none placeholder:text-ink-faint max-sm:h-11 max-sm:text-[16px]"
          />
          {text && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => {
                search("", 0);
                input.current?.focus();
              }}
              className="flex shrink-0 cursor-pointer items-center justify-center text-ink-faint max-sm:size-11"
            >
              <Icon name="close" size={16} />
            </button>
          )}
        </div>
        <div className="contents max-[860px]:in-data-searching:hidden">{children}</div>
      </div>
    </>
  );
}

/** Keeps the page tall enough while searching that a short result list doesn't
 *  pull the stuck search bar back down the screen. */
export const searchResultsCls = (query: string) => (query.trim() ? "max-[860px]:min-h-dvh" : "");
