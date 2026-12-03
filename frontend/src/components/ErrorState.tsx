import { useContext } from 'react'
import { CloudOff, Lock, SearchX, TriangleAlert, type LucideIcon } from 'lucide-react'
import { Button, buttonVariants } from '@/components/ui/button'
import { errorKind, kindOfMessage, type ErrorKind } from '@/lib/errors'
import { PageRetryContext } from '@/lib/pageRetry'
import { cn } from '@/lib/utils'

const KINDS: Record<ErrorKind, { icon: LucideIcon; title: string; hint?: string; retry: boolean }> = {
  offline: {
    icon: CloudOff,
    title: 'Nu ai internet',
    hint: 'Ce ai lucrat nu se pierde: răspunsurile se salvează și se trimit când revii.',
    retry: true,
  },
  forbidden: { icon: Lock, title: 'Nu ai acces aici', retry: false },
  notFound: { icon: SearchX, title: 'Nu am găsit pagina', retry: false },
  server: { icon: TriangleAlert, title: 'Nu s-a încărcat', retry: true },
}

/**
 * What a page shows when it could not load, the same everywhere: what kind of failure (no internet, no access, not
 * found, the server), the reason in words, and the way forward - try again without reloading the app (PageRetryContext)
 * or go back home where trying again changes nothing. The kind comes from `error` (the failed call, by HTTP status),
 * else from `kind`, else from the words of `message` (most pages keep only those). For a load only: a refused action
 * stays a plain message, since the button that caused it is still on screen.
 */
export function ErrorState({ message, kind, error }: { message: string; kind?: ErrorKind; error?: unknown }) {
  const retry = useContext(PageRetryContext)
  const k = error !== undefined ? errorKind(error) : kind ?? kindOfMessage(message)
  const { icon: Icon, title, hint, retry: canRetry } = KINDS[k]

  return (
    <div
      role="alert"
      data-testid="error-state"
      data-kind={k}
      className={cn(
        'flex flex-wrap items-start gap-3 rounded-lg border px-3 py-3 text-sm',
        k === 'server' ? 'border-destructive/30 bg-destructive/5' : 'border-border bg-muted/40',
      )}
    >
      <Icon aria-hidden="true" className={cn('mt-0.5 size-5 shrink-0', k === 'server' ? 'text-destructive' : 'text-muted-foreground')} />
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="font-medium">{title}</p>
        <p className={k === 'server' ? 'text-destructive' : 'text-muted-foreground'}>{message}</p>
        {hint && <p className="text-muted-foreground">{hint}</p>}
      </div>
      {canRetry ? (
        <Button size="sm" variant="outline" onClick={retry}>Reîncearcă</Button>
      ) : (
        // A plain link (a fresh start), so this also works where a page failed before the router had anything to show.
        <a href="/" className={buttonVariants({ size: 'sm', variant: 'outline' })}>Acasă</a>
      )}
    </div>
  )
}
