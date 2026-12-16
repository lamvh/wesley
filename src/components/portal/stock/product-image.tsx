"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { Icon } from "@/components/shared/icons";
import { isWebUrl } from "@/lib/product-link";

// A product's photo from its image link. Without a link, or when the address
// doesn't load as an image, it shows a neutral box so rows stay aligned.
export function ProductImage({ src, alt, className, iconSize = 16 }: { src?: string; alt: string; className?: string; iconSize?: number }) {
  // Remembers which address failed, so a corrected link gets a fresh try.
  const [failed, setFailed] = useState<string | null>(null);
  const box = cn("shrink-0 rounded-[8px] border border-line-soft", className);

  if (!src || !isWebUrl(src) || failed === src) {
    return (
      <span aria-hidden className={cn("flex items-center justify-center bg-cream text-ink-faint/60", box)}>
        <Icon name="stock" size={iconSize} />
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- arbitrary external host, can't go through next/image
    <img src={src} alt={alt} loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(src)} className={cn("bg-white object-contain", box)} />
  );
}
