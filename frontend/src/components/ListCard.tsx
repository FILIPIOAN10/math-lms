import type { ComponentProps, ReactNode } from 'react'
import { LoadingRows } from '@/components/LoadingCards'
import { Card } from '@/components/ui/card'
import { cn } from '@/lib/utils'

/**
 * A list as one card with a thin line between rows, instead of one card per item: denser, and the eye runs down one
 * edge. `label` names the list for a screen reader. While `loading`, grey lines stand in for the rows.
 */
export function ListCard({
  label,
  loading = false,
  loadingRows = 4,
  className,
  children,
}: {
  label: string
  loading?: boolean
  loadingRows?: number
  className?: string
  children?: ReactNode
}) {
  return (
    <Card className={cn('gap-0 py-0', className)}>
      {loading ? (
        <div className="px-4 py-2">
          <LoadingRows rows={loadingRows} label="Se încarcă..." />
        </div>
      ) : (
        <ul aria-label={label} className="divide-y divide-border">
          {children}
        </ul>
      )}
    </Card>
  )
}

/**
 * One row of a ListCard: the text on the left (title, a grey line of details, a status), the actions and the "⋯" menu
 * on the right. On a phone the actions go under the text instead of squeezing it.
 */
export function ListRow({ className, ...props }: ComponentProps<'li'>) {
  return (
    <li
      className={cn('flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-muted/50', className)}
      {...props}
    />
  )
}
