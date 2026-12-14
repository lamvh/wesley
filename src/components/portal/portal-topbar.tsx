"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/shared/icons";
import { BrandLogo } from "@/components/shared/brand-logo";
import { signOut as signOutAction } from "@/lib/actions/auth";
import { MARKETING_SITE_ENABLED } from "@/lib/site-flags";

export function PortalTopbar() {
  const router = useRouter();

  async function signOut() {
    await signOutAction();
    router.replace("/login");
    router.refresh();
  }

  return (
    <header className="sticky top-0 z-20 flex items-center gap-5 border-b border-line bg-cream/90 px-[30px] py-[13px] backdrop-blur-sm max-[860px]:px-4 max-[860px]:py-[10px] max-md:flex-wrap max-md:gap-y-[10px]">
      {/* Phones/tablets have no sidebar, so the topbar carries the brand. */}
      <Link
        href="/portal"
        aria-label="Portal home"
        className="hidden items-center gap-[10px] max-[860px]:flex"
      >
        <BrandLogo size={34} />
        <span className="font-serif text-[18px] font-semibold text-ink">Wesley</span>
      </Link>
      <div className="tb-search flex w-full max-w-[360px] flex-1 items-center gap-[10px] rounded-[11px] border border-line bg-cream-2 px-[14px] py-[8px] transition-colors focus-within:border-navy focus-within:bg-cream-3 max-sm:hidden">
        <Icon name="search" size={18} className="shrink-0 text-search-placeholder" />
        <input
          type="search"
          aria-label="Search residents, staff, stock"
          placeholder="Search residents, staff, stock…"
          className="min-w-0 flex-1 bg-transparent text-[14px] text-ink outline-none placeholder:text-search-placeholder [&::-webkit-search-cancel-button]:appearance-none"
        />
        <kbd className="hidden shrink-0 rounded-[6px] border border-line-soft bg-cream px-[6px] py-[2px] text-[11px] font-semibold text-ink-faint lg:inline-block">
          ⌘K
        </kbd>
      </div>
      <div className="flex-1" />
      <div className="text-right leading-[1.15] max-md:hidden">
        <div className="text-[13.5px] font-semibold text-ink-soft">
          Saturday, 11 July
        </div>
              </div>
      {MARKETING_SITE_ENABLED && (
        <Link
          href="/"
          className="rounded-[10px] border border-line-strong px-[14px] py-[9px] text-[13.5px] font-semibold text-navy max-[860px]:hidden"
        >
          View website
        </Link>
      )}
      <button
        type="button"
        onClick={signOut}
        aria-label="Sign out"
        className="flex items-center gap-[6px] rounded-[10px] border border-line-strong px-[12px] py-[9px] text-[13.5px] font-semibold text-navy hover:bg-cream-2"
      >
        <Icon name="logout" size={17} />
        <span className="max-[860px]:hidden">Sign out</span>
      </button>
    </header>
  );
}
