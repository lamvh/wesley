import Image from "next/image";
import { cn } from "@/lib/utils";

/** Wesley Home & Care logo (public/brand/wesley-logo.png - round navy badge,
 *  transparent corners). The single brand mark for the whole app: marketing
 *  nav/footer, portal sidebar, login and access screens. `size` = px. */
export function BrandLogo({ size, className, priority }: { size: number; className?: string; priority?: boolean }) {
  return (
    <Image
      src="/brand/wesley-logo.png"
      alt="Wesley Home & Care"
      width={size}
      height={size}
      priority={priority}
      className={cn("shrink-0 rounded-full", className)}
    />
  );
}
