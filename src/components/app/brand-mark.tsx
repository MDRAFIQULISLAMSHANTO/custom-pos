import Image from "next/image";
import { cn } from "@/lib/utils";

/** The Faiyaz symbol. Decorative: the name is always written beside or below it. */
export function BrandMark({ className }: { className?: string }) {
  return <Image src="/brand/faiyaz-symbol-simple.svg" alt="" width={44} height={44} unoptimized priority className={cn("size-11 shrink-0", className)} />;
}
