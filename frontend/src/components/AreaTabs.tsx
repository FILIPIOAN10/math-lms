import { Link } from 'react-router-dom'
import { cn } from '@/lib/utils'

export interface AreaTab {
  to: string
  label: string
  testId?: string
}

/** The pages of one menu link as tabs under the page's title; `current` is the address of the one shown. */
export function AreaTabs({ label, tabs, current }: { label: string; tabs: readonly AreaTab[]; current: string }) {
  return (
    <nav aria-label={label} className="flex gap-1 border-b">
      {tabs.map((tab) => (
        <Link
          key={tab.to}
          to={tab.to}
          aria-current={tab.to === current ? 'page' : undefined}
          data-testid={tab.testId}
          className={cn(
            '-mb-px border-b-2 px-3 py-2 touch:py-3 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
            tab.to === current
              ? 'border-foreground text-foreground'
              : 'border-transparent text-muted-foreground hover:text-foreground',
          )}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  )
}
