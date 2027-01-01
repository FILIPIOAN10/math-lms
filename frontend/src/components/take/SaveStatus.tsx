import { Check, CloudOff, LoaderCircle } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * The whole paper's state in one word next to the count, so the student never wonders whether their work is kept:
 * "Offline" (sent once the connection is back), "Se salvează…" while something is on its way, "Salvat" otherwise.
 * Only seen: the connection banner and each question's own line already tell a screen reader.
 */
export function SaveStatus({ online, waiting, sending, answered }: { online: boolean; waiting: boolean; sending: boolean; answered: number }) {
  const [Icon, text, className] = !online || waiting
    ? [CloudOff, online ? 'Se reîncearcă' : 'Offline', 'text-warning-foreground']
    : sending
      ? [LoaderCircle, 'Se salvează…', 'text-muted-foreground']
      : answered > 0 ? [Check, 'Salvat', 'text-success-foreground'] : [null, '', '']
  if (!Icon) return null
  return (
    <p data-testid="save-status" aria-hidden="true" title={text} className={cn('flex items-center gap-1 text-xs font-medium', className)}>
      <Icon className={cn('size-3.5', Icon === LoaderCircle && 'animate-spin motion-reduce:animate-none')} />
      {/* On a phone the icon alone: the clock needs the room. */}
      <span className="max-sm:hidden">{text}</span>
    </p>
  )
}

