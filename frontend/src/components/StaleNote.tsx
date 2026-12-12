/**
 * Under a page title when a refresh failed and the page still shows what it loaded last time (`error !== null && data !== undefined`):
 * says so, so nobody takes old data for current, and offers to try again.
 */
export function StaleNote({ onRetry }: { onRetry: () => void }) {
  return (
    <p className="text-sm text-muted-foreground" role="status" data-testid="stale-note">
      Nu am putut actualiza; vezi datele de data trecută.{' '}
      <button type="button" className="underline hover:text-foreground" onClick={onRetry}>
        Încearcă din nou
      </button>
    </p>
  )
}
