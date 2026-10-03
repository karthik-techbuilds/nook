// Shown the moment you tap a tab or link, while the page's data loads.
// Prefetched with the link, so it appears with no wait.
export default function Loading() {
  const bar = "rounded-lg bg-border/60 motion-safe:animate-pulse";
  return (
    <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading">
      <div className={`${bar} h-8 w-40`} />
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
          <div className={`${bar} h-5 w-1/3`} />
          <div className={`${bar} h-11 w-full`} />
          <div className={`${bar} h-11 w-full`} />
        </div>
      ))}
    </div>
  );
}
