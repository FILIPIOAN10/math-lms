import { useEffect, useState } from 'react'
import { LoadFailed } from '@/components/LoadFailed'
import { HomeSection } from '@/components/home/HomeBits'
import { MistakeCard } from '@/components/mistakes/MistakeCard'
import { Card, CardContent } from '@/components/ui/card'
import { getChildMistakeSummary, getStudentMistakes, type MistakeNotebook, type MistakeSummary } from '@/lib/api'
import { chapterHeading } from '@/lib/mistakeNotebook'

/** The parent's view of the notebook: how many mistakes to work on and learned, per chapter - never the answers. */
export function ChildMistakesSummary({ childId }: { childId: number }) {
  const [summary, setSummary] = useState<MistakeSummary | null>(null)

  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    setSummary(null)
    setFailed(false)
    getChildMistakeSummary(childId).then((s) => !cancelled && setSummary(s)).catch(() => !cancelled && setFailed(true))
    return () => {
      cancelled = true
    }
  }, [childId, attempt])

  if (failed) return <LoadFailed message="Caietul de greșeli nu s-a încărcat." onRetry={() => setAttempt((n) => n + 1)} />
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

/** The teacher's view of one student's notebook, on the student's page: folded, every entry with the key. */
export function StudentMistakesSection({ studentId }: { studentId: number }) {
  const [notebook, setNotebook] = useState<MistakeNotebook | null>(null)

  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    setNotebook(null)
    setFailed(false)
    getStudentMistakes(studentId).then((n) => !cancelled && setNotebook(n)).catch(() => !cancelled && setFailed(true))
    return () => {
      cancelled = true
    }
  }, [studentId, attempt])

  if (failed) return <LoadFailed message="Caietul de greșeli nu s-a încărcat." onRetry={() => setAttempt((n) => n + 1)} />
  if (!notebook) return null
  return (
    <details data-testid="student-mistakes" className="space-y-3">
      <summary className="cursor-pointer font-medium">
        Caiet de greșeli ({notebook.open} de lucrat · {notebook.learned} învățate)
      </summary>
      <div className="mt-3 space-y-4">
        {notebook.chapters.length === 0 && <p className="text-sm text-muted-foreground">Nicio greșeală.</p>}
        {notebook.chapters.map((chapter) => (
          <section key={chapter.code ?? 'none'} className="space-y-2">
            <h3 className="font-medium">{chapterHeading(chapter)}</h3>
            {chapter.entries.map((entry) => <MistakeCard key={entry.id} entry={entry} readOnly teacherView />)}
          </section>
        ))}
      </div>
    </details>
  )
}
