import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { ListCard, ListRow } from '@/components/ListCard'
import { Page } from '@/components/Page'
import { PageHeader } from '@/components/PageHeader'
import { roCount } from '@/lib/format'
import { useOpenMistakes, useReviewToday } from '@/lib/queries'
import { PRACTICE_PAGES } from '@/lib/roles'

/**
 * "Exersez": every way to practise in one list, the daily one first, each with a line saying when to use it. The two
 * with work waiting say how much; the counts are extras, so the page never waits for them.
 */
export function PracticeHubPage() {
  const review = useReviewToday().data
  const mistakes = useOpenMistakes().data
  const waiting: Record<string, string | null> = {
    '/review': review && review.remainingToday > 0 ? `${roCount(review.remainingToday, 'întrebare', 'întrebări')} azi` : null,
    '/caiet-greseli': mistakes && mistakes.open > 0 ? `${mistakes.open} de lucrat` : null,
  }
  return (
    <Page width="read">
      <PageHeader title="Exersez" description="Alege cum vrei să lucrezi azi." />
      <ListCard label="Moduri de a exersa">
        {PRACTICE_PAGES.map(({ to, label, text, icon: Icon, testId }) => (
          <ListRow key={to} className="p-0">
            <Link
              to={to}
              data-testid={testId}
              className="flex w-full items-center gap-3 px-4 py-3 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
            >
              <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Icon className="size-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{label}</span>
                <span className="block text-sm text-muted-foreground">{text}</span>
              </span>
              {waiting[to] && (
                <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">{waiting[to]}</span>
              )}
              <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
            </Link>
          </ListRow>
        ))}
      </ListCard>
    </Page>
  )
}
