export function FeedGridSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="mt-6 grid gap-6 md:grid-cols-2 lg:grid-cols-3" aria-busy="true" aria-label="Loading meals">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
        >
          <div className="aspect-[4/3] w-full animate-pulse bg-[var(--bg-subtle)]" />
          <div className="space-y-3 p-4">
            <div className="h-5 w-3/4 animate-pulse rounded bg-[var(--bg-subtle)]" />
            <div className="h-3.5 w-2/3 animate-pulse rounded bg-[var(--bg-subtle)]" />
            <div className="border-t border-[var(--border-hairline)] pt-3">
              <div className="h-10 w-full animate-pulse rounded-lg bg-[var(--bg-subtle)]" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function DashboardViewSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading workspace module">
      <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-4">
        <div className="space-y-2">
          <div className="h-6 w-48 animate-pulse rounded bg-[var(--bg-subtle)]" />
          <div className="h-3.5 w-64 animate-pulse rounded bg-[var(--bg-subtle)]" />
        </div>
        <div className="h-9 w-28 animate-pulse rounded-lg bg-[var(--bg-subtle)]" />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        {[1, 2, 3].map((k) => (
          <div
            key={k}
            className="h-24 animate-pulse rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
          />
        ))}
      </div>

      <div className="h-64 animate-pulse rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]" />
    </div>
  );
}

export function ImpactTableSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading impact summary">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((k) => (
          <div
            key={k}
            className="h-24 animate-pulse rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
          />
        ))}
      </div>
      <div className="h-56 animate-pulse rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]" />
    </div>
  );
}

export function ModalSkeleton() {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      aria-busy="true"
      aria-label="Opening panel"
    >
      <div className="w-full max-w-md space-y-4 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 shadow-xl">
        <div className="h-6 w-40 animate-pulse rounded bg-[var(--bg-subtle)]" />
        <div className="h-11 w-full animate-pulse rounded-lg bg-[var(--bg-subtle)]" />
        <div className="h-11 w-full animate-pulse rounded-lg bg-[var(--bg-subtle)]" />
        <div className="h-11 w-full animate-pulse rounded-lg bg-[var(--bg-subtle)]" />
      </div>
    </div>
  );
}
