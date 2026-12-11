import { Skeleton } from "@/components/ui/skeleton";

/**
 * Visibility of system status (Nielsen #1). Every screen here is live money
 * and stock read per user, so a navigation waits on the database — and until
 * now it waited on the screen you left, with nothing to say the tap had
 * landed. The chrome stays put (it lives in the layout); only the content
 * region reports that it is working.
 */
export default function Loading() {
  return (
    <div aria-busy="true" aria-live="polite" className="flex animate-pulse flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-6 w-56 rounded-lg" />
        <Skeleton className="h-3.5 w-40 rounded" />
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-20 rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-72 rounded-xl" />
    </div>
  );
}
