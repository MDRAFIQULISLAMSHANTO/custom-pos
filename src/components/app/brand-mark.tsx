export function BrandMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={`inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-brand font-display text-xs font-extrabold text-white ${className ?? ""}`}
    >
      M
    </span>
  );
}
