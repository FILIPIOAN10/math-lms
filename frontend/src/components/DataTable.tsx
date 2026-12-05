import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/lib/utils'

/**
 * The app's one table look. The box scrolls both ways inside a fixed height, so the header row stays in view while the
 * rows scroll under it and the first column (usually the name) stays put while the numbers scroll sideways on a phone.
 * Rows are 44px with a muted hover; numbers line up on the right (`numeric`).
 *
 * Build it from the pieces: <DataTable label><thead><tr><Th/>…</tr></thead><tbody><Tr><Td/>…</Tr></tbody></DataTable>.
 * The first cell of a row may be a <Th scope="row"> (a name) or a <Td>; either way it is the sticky column.
 */
export function DataTable({
  label,
  className,
  children,
}: {
  /** What a screen reader calls the table. */
  label?: string
  /** Extra classes for the scrolling box, e.g. a different max height. */
  className?: string
  children: ReactNode
}) {
  return (
    <div className={cn('max-h-[70dvh] overflow-auto', className)}>
      <table aria-label={label} className="w-full border-separate border-spacing-0 text-sm">
        {children}
      </table>
    </div>
  )
}

/** The opaque colour a sticky cell takes under a hovered row: the row's muted tint over the card (written out in full
 * in Td too: Tailwind only sees whole class names). */
const STICKY_HOVER = 'group-hover/row:bg-[color-mix(in_oklch,var(--color-muted)_50%,var(--color-card))]'

/**
 * A header cell. Column headers (the default) stick to the top; the first one also to the left, above the rest. With
 * `scope="row"` it heads a row instead (a student's name): sticky on the left like the first column.
 */
export function Th({ numeric = false, scope = 'col', className, ...props }: ComponentProps<'th'> & { numeric?: boolean }) {
  return (
    <th
      scope={scope}
      className={cn(
        'px-3 text-left whitespace-nowrap',
        scope === 'col'
          ? 'sticky top-0 z-10 h-10 bg-card text-xs font-medium text-muted-foreground shadow-[inset_0_-1px_0_var(--color-border)] first:left-0 first:z-20'
          : cn('sticky left-0 z-[5] border-t bg-card py-2 font-medium', STICKY_HOVER),
        numeric && 'text-right',
        className,
      )}
      {...props}
    />
  )
}

/** A body row: 44px high, tinted on hover. */
export function Tr({ className, ...props }: ComponentProps<'tr'>) {
  return <tr className={cn('group/row h-11 transition-colors hover:bg-muted/50', className)} {...props} />
}

/** A body cell; `numeric` right-aligns with figures of one width. The first cell of a row sticks to the left. */
export function Td({ numeric = false, className, ...props }: ComponentProps<'td'> & { numeric?: boolean }) {
  return (
    <td
      className={cn(
        'border-t px-3 py-2 first:sticky first:left-0 first:z-[5] first:bg-card',
        'first:group-hover/row:bg-[color-mix(in_oklch,var(--color-muted)_50%,var(--color-card))]',
        numeric && 'text-right tabular-nums',
        className,
      )}
      {...props}
    />
  )
}
