import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { ErrorState } from '@/components/ErrorState'
import { LoadingCards } from '@/components/LoadingCards'
import { getQuizStudents, type QuizStudentsDto } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { roCount } from '@/lib/format'
import { formatGrade, GRADE_TEXT, gradeBand, romanianGrade } from '@/lib/grades'
import { cn } from '@/lib/utils'

/** A chapter's name, linked to its EN page when it has one (a textbook chapter has none). */
function ChapterName({ enChapterId, code, title }: { enChapterId: number | null; code: string | null; title: string }) {
  const name = code ? `${code} ${title}` : title
  return enChapterId === null
    ? <span className="font-medium">{name}</span>
    : <Link to={`/capitole/${enChapterId}`} className="font-medium text-primary hover:underline">{name}</Link>
}

/**
 * „Pe elevi” on a test's statistics: one line per student, the weakest first - the grade, the chapters to work on (under
 * 70% of their points in this test) and the questions where points were lost - and above them the chapters most of the
 * class is weak at. Computed from the papers that count; no model is asked.
 */
export function QuizStudentsPanel({ quizId }: { quizId: number }) {
  const [data, setData] = useState<QuizStudentsDto | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    getQuizStudents(quizId)
      .then((d) => !cancelled && setData(d))
      .catch((e) => !cancelled && setError(errorMessage(e)))
    return () => {
      cancelled = true
    }
  }, [quizId])

  if (error) return <ErrorState message={error} />
  if (!data) return <LoadingCards />
  if (data.students.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Niciun elev nu a fost notat încă la acest test. Lista apare după prima notă finală.
      </p>
    )
  }

  return (
    <div className="space-y-3">
      {data.classFocus.length > 0 && (
        <Card>
          <CardContent className="space-y-1 py-4 text-sm" data-testid="class-focus">
            <h2 className="font-medium">Clasa are de lucrat la</h2>
            <ul className="space-y-1">
              {data.classFocus.map((t) => (
                <li key={`${t.enChapterId}-${t.title}`}>
                  <ChapterName {...t} />
                  <span className="text-muted-foreground">
                    {' '}· {roCount(t.students, 'elev', 'elevi')} sub 70% · clasa a luat {t.percent}% din puncte
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <ul className="space-y-2">
        {data.students.map((s) => {
          const grade = romanianGrade(s.score, data.maxScore)
          return (
            <li key={s.studentId}>
              <Card>
                <CardContent className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm" data-testid="student-focus">
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="flex flex-wrap items-baseline gap-x-3">
                      <Link to={`/admin/students/${s.studentId}`} className="font-medium hover:underline">{s.fullName}</Link>
                      {grade !== null && (
                        <span className={cn('font-semibold tabular-nums', GRADE_TEXT[gradeBand(grade)])}>
                          nota {formatGrade(grade)}
                        </span>
                      )}
                      <span className="tabular-nums text-muted-foreground">{s.score} / {data.maxScore} p</span>
                    </p>
                    {s.missed.length === 0 ? (
                      <p className="text-success-foreground">Totul corect ✓</p>
                    ) : (
                      <>
                        {s.focus.length > 0 && (
                          <p>
                            <span className="text-muted-foreground">De lucrat la: </span>
                            {s.focus.map((f, i) => (
                              <span key={`${f.enChapterId}-${f.title}`}>
                                {i > 0 && '; '}
                                <ChapterName {...f} />
                                <span className="tabular-nums text-muted-foreground"> · {f.earned} / {f.possible} p</span>
                              </span>
                            ))}
                          </p>
                        )}
                        <p className="text-muted-foreground">Greșite: {s.missed.join(', ')}</p>
                      </>
                    )}
                  </div>
                  <Link
                    to={`/admin/grading?attempt=${s.attemptId}`}
                    className={buttonVariants({ size: 'sm', variant: 'outline' })}
                  >
                    Vezi lucrarea
                  </Link>
                </CardContent>
              </Card>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
