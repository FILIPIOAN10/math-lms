import { useState } from 'react'
import { LoadFailed } from '@/components/LoadFailed'
import { HomeSection } from '@/components/home/HomeBits'
import { MistakeCard } from '@/components/mistakes/MistakeCard'
import { ShowMore } from '@/components/ShowMore'
import { Card, CardContent } from '@/components/ui/card'
import { useChildMistakeSummary, useStudentMistakes } from '@/lib/queries'
import { chapterHeading, firstMistakes } from '@/lib/mistakeNotebook'
import { useGrowingList } from '@/lib/useShown'

/** The parent's view of the notebook: how many mistakes to work on and learned, per chapter - never the answers. */
export function ChildMistakesSummary({ childId }: { childId: number }) {
  const summaryQuery = useChildMistakeSummary(childId)
  const summary = summaryQuery.data ?? null

  if (summaryQuery.isError && !summaryQuery.isFetching) {
    return <LoadFailed message="Caietul de greșeli nu s-a încărcat." onRetry={() => void summaryQuery.refetch()} />
  }
  if (!summary || summary.open + summary.learned === 0) return null
  return (
    <HomeSection title="Caietul de greșeli">
      <Card data-testid="child-mistakes">
        <CardContent className="space-y-1 py-4 text-sm">
          <p className="font-medium">{summary.open} de lucrat · {summary.learned} învățate</p>
          <ul className="space-y-0.5 text-muted-foreground">
            {summary.chapters.map((c) => (
              <li key={c.code ?? 'none'}>{chapterHeading({ ...c, chapterId: null, entries: [] })}</li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </HomeSection>
  )
}

/**
 * The teacher's view of one student's notebook, on the student's page: folded, every entry with the key. Drawn only
 * once it is opened: a hundred cards of formulas slowed the whole page down.
 */
export function StudentMistakesSection({ studentId }: { studentId: number }) {
  const notebookQuery = useStudentMistakes(studentId)
  const notebook = notebookQuery.data ?? null
  const [opened, setOpened] = useState(false)
  const { shown, more } = useGrowingList(5)

  if (notebookQuery.isError && !notebookQuery.isFetching) {
    return <LoadFailed message="Caietul de greșeli nu s-a încărcat." onRetry={() => void notebookQuery.refetch()} />
  }
  if (!notebook) return null
  return (
    <details data-testid="student-mistakes" className="space-y-3" onToggle={(e) => setOpened(e.currentTarget.open)}>
      <summary className="cursor-pointer font-medium">
        Caiet de greșeli ({notebook.open} de lucrat · {notebook.learned} învățate)
      </summary>
      {opened && <div className="mt-3 space-y-4">
        {notebook.chapters.length === 0 && <p className="text-sm text-muted-foreground">Nicio greșeală.</p>}
        {firstMistakes(notebook.chapters, shown).map((chapter) => (
          <section key={chapter.code ?? 'none'} className="space-y-2">
            <h3 className="font-medium">{chapterHeading(chapter)}</h3>
            {chapter.entries.map((entry) => <MistakeCard key={entry.id} entry={entry} readOnly teacherView />)}
          </section>
        ))}
        <ShowMore remaining={notebook.chapters.reduce((sum, c) => sum + c.entries.length, 0) - shown} onMore={more} />
      </div>}
    </details>
  )
}
