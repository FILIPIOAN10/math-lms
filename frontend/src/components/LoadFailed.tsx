import { Button } from '@/components/ui/button'

/**
 * One line for a section that could not load: says so (rather than looking empty) and offers to try again.
 * A whole page that failed uses ErrorState instead.
 */
export function LoadFailed({ onRetry, message = 'Nu am putut încărca.' }: { onRetry?: () => void; message?: string }) {
  return (
    <div role="alert" data-testid="load-failed" className="flex flex-wrap items-center gap-2 py-2 text-sm text-destructive">
      <span>{message}</span>
      {onRetry && <Button size="sm" variant="outline" onClick={onRetry}>Reîncearcă</Button>}
    </div>
  )
}
