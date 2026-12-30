import type { ReactNode } from "react";
import { BrandMark } from "./brand-mark";

/** One card in the middle of an empty page: locked, closed, offline. */
export function CenteredPage({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-surface p-4">
      <div className="card-surface flex w-full max-w-[440px] flex-col items-center gap-5 p-6 text-center md:p-8">
        <BrandMark />
        {children}
      </div>
    </main>
  );
}
