import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { EmptyArt } from '@/components/EmptyArt'
import { buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import type { EmptyText } from '@/lib/emptyStates'
import { cn } from '@/lib/utils'

/**
 * "Nothing here", the same on every page: a picture, what is (not) there, and the way forward - never a bare grey
 * sentence. The words come from lib/emptyStates (one place for every role and page), or are passed in. `inline` drops
 * the card for a list that already sits in one.
 */
export function EmptyState({
  text,
  title,
  body,
  symbol,
  action,
  inline = false,
  testId = 'empty-state',
}: {
  /** The words from lib/emptyStates; `title` / `body` / `symbol` override them one by one. */
  text?: EmptyText
  title?: string
  body?: ReactNode
  symbol?: string
  /** A button of its own (one that does something on this page); else the link of `text`, if any. */
  action?: ReactNode
  inline?: boolean
  testId?: string
}) {
  const heading = title ?? text?.title
  const line = body ?? text?.body
  const link = text?.action
  const content = (
    <div data-testid={testId} className={cn('flex flex-col items-center gap-3 text-center text-sm', inline ? 'py-4' : 'py-8')}>
      <EmptyArt symbol={symbol ?? text?.symbol ?? 'x²'} />
      <div className="max-w-sm space-y-1">
        {heading && <p className="font-medium text-foreground">{heading}</p>}
        {line && <p className="text-muted-foreground">{line}</p>}
      </div>
      {action ?? (link && <Link to={link.to} className={buttonVariants({ size: 'sm', variant: 'outline' })}>{link.label}</Link>)}
    </div>
  )
  if (inline) return content
  return (
    <Card>
      <CardContent className="px-4">{content}</CardContent>
    </Card>
  )
}
