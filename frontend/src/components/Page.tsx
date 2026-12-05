import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

/**
 * How wide a page may grow, one place for all of them: `read` for reading and filling in (a test being taken, a
 * result, a lesson, a form), `work` for the lists a teacher works through and the home pages, `wide` for the screens
 * that lay things side by side (grading with the photo, the mastery grid, messages).
 */
export const PAGE_WIDTH = { read: 'max-w-3xl', work: 'max-w-5xl', wide: 'max-w-7xl' } as const

export type PageWidth = keyof typeof PAGE_WIDTH

/** The frame of a page inside the app: the same side margins and spacing everywhere, centred at its width. */
export function Page({
  width = 'work',
  className,
  children,
}: {
  width?: PageWidth
  /** Extra classes on the column (e.g. room at the bottom for a fixed bar). */
  className?: string
  children: ReactNode
}) {
  return (
    <div className="px-4 py-4 sm:px-6 lg:px-8 lg:py-6">
      <div className={cn('mx-auto space-y-4 lg:space-y-6', PAGE_WIDTH[width], className)}>{children}</div>
    </div>
  )
}
