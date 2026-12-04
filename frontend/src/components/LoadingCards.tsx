/**
 * What a page shows while its data loads: grey cards roughly the shape of the cards that will replace them, so the page
 * does not jump from one line of text to a screen of content. A screen reader hears "Se încarcă..." once (role
 * status); the pulse stops for anyone who asked their device for less motion.
 */
export function LoadingCards({ cards = 3 }: { cards?: number }) {
  return (
    <div role="status" aria-busy="true" className="space-y-3">
      <span className="sr-only">Se încarcă...</span>
      {Array.from({ length: cards }, (_, i) => (
        <div key={i} data-testid="skeleton-card" aria-hidden="true" className="space-y-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
          <div className="h-4 w-2/5 animate-pulse rounded bg-muted motion-reduce:animate-none" />
          <div className="h-3 w-4/5 animate-pulse rounded bg-muted motion-reduce:animate-none" />
          <div className="h-3 w-3/5 animate-pulse rounded bg-muted motion-reduce:animate-none" />
        </div>
      ))}
    </div>
  )
}

/**
 * The same idea for a list inside a card, a menu or a dialog: a few grey lines instead of "Se încarcă…". `label` is what
 * a screen reader hears (a polite status).
 */
export function LoadingRows({ rows = 2, label = 'Se încarcă...' }: { rows?: number; label?: string }) {
  return (
    <div role="status" aria-busy="true" className="space-y-2 py-2">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} data-testid="skeleton-row" aria-hidden="true"
             className={`h-3 animate-pulse rounded bg-muted motion-reduce:animate-none ${i % 2 === 0 ? 'w-4/5' : 'w-3/5'}`} />
      ))}
    </div>
  )
}

/** While the app does not yet know who is signed in, or a page's code is still downloading: the page's own shape. */
export function LoadingPage() {
  return (
    <div className="mx-auto w-full max-w-3xl p-4 sm:p-6">
      <LoadingCards />
    </div>
  )
}
