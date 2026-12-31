import { useState } from 'react'
import { ClipboardList } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { ClassAnnouncements } from '@/components/Announcements'
import { ClassInviteDialog } from '@/components/ClassInviteDialog'
import { ClassTabs } from '@/components/ClassTabs'
import { DataTable, Td, Th, Tr } from '@/components/DataTable'
import { EmptyState } from '@/components/EmptyState'
import { ErrorState } from '@/components/ErrorState'
import { LeaderboardSwitch } from '@/components/Gamification'
import { LoadFailed } from '@/components/LoadFailed'
import { LoadingCards } from '@/components/LoadingCards'
import { Page } from '@/components/Page'
import { PageHeader } from '@/components/PageHeader'
import { ArchivedClass, ClassProblem } from '@/components/content/ArchivedClass'
import { DemoClassBanner } from '@/components/content/DemoClass'
import { EnrollDialog } from '@/components/content/ContentDialogs'
import { ExitTicketDialog } from '@/components/live/ExitTicketDialog'
import { HomeRow, HomeSection } from '@/components/home/HomeBits'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { dueCountdown } from '@/lib/assignments'
import { EMPTY } from '@/lib/emptyStates'
import { errorMessage } from '@/lib/errors'
import { roCount } from '@/lib/format'
import { formatGrade, GRADE_TEXT, gradeBand, romanianGrade } from '@/lib/grades'
import { upcomingDeadlines } from '@/lib/home'
import { PageRetryContext } from '@/lib/pageRetry'
import { useAssignments, useClasses, useClassReview, useRefresh, useStudentRows } from '@/lib/queries'
import { queryKeys } from '@/lib/queryKeys'
import { cn } from '@/lib/utils'

/** The homework shown here; the rest is one click away, on Teme. */
const HOMEWORK_SHOWN = 3

/**
 * One class as the teacher works with it: the homework running now, its students (the latest grade, today's review)
 * and what is set for all of them. The other tabs hold the chapters map, the books and the reports for parents. A class
 * in the archive shows its gradebook instead.
 */
export function AdminClassPage() {
  const id = Number(useParams().classId)
  const refresh = useRefresh()
  const classesQuery = useClasses()
  const schoolClass = classesQuery.data?.find((c) => c.id === id) ?? null
  // Everyone enrolled, with their daily review: the list of the page.
  const reviewQuery = useClassReview(id)
  const students = reviewQuery.data && [...reviewQuery.data].sort((a, b) => a.fullName.localeCompare(b.fullName, 'ro'))
  const rowsQuery = useStudentRows()
  const grades = new Map((rowsQuery.data ?? []).map((r) => [
    r.studentId, r.lastScore !== null && r.lastMaxScore !== null ? romanianGrade(r.lastScore, r.lastMaxScore) : null,
  ]))
  const [loadedAt] = useState(() => Date.now()) // "now" of the deadlines: fixed when the page is shown
  // Homework for a few students (catch-up, one per level) stays on Teme: here it would be a row per student.
  const homeworkQuery = useAssignments()
  const homework = upcomingDeadlines(
    (homeworkQuery.data ?? []).filter((a) => a.schoolClassId === id && a.forStudents === 0), loadedAt, HOMEWORK_SHOWN)
  const extrasFailed = rowsQuery.error !== null || homeworkQuery.error !== null
  const [dialog, setDialog] = useState<'invite' | 'enroll' | 'ticket' | null>(null)

  if (classesQuery.data !== undefined && schoolClass === null) return <ArchivedClass id={id} />
  if (classesQuery.error !== null && !classesQuery.data) return <ClassProblem message={errorMessage(classesQuery.error)} />

  return (
    <Page width="work">
      <PageHeader
        title={schoolClass?.name ?? 'Clasă'}
        description={students && roCount(students.length, 'elev', 'elevi')}
        breadcrumbs={[{ label: 'Clase', to: '/admin/content' }, { label: schoolClass?.name ?? 'Clasă' }]}
        actions={schoolClass && (
          <>
            {!schoolClass.demo && (
              <Button variant="outline" onClick={() => setDialog('enroll')}>Adaugă sau scoate elevi</Button>
            )}
            {students && students.length > 0 && (
              <Button variant="outline" onClick={() => setDialog('ticket')}>Bilet de ieșire</Button>
            )}
            {!schoolClass.demo && <Button onClick={() => setDialog('invite')}>Invită elevi</Button>}
          </>
        )}
      />
      {schoolClass?.demo && <DemoClassBanner />}
      <ClassTabs classId={id} current="students" />

      {extrasFailed && (
        <LoadFailed message="Temele sau ultimele note nu s-au încărcat."
          onRetry={() => { void rowsQuery.refetch(); void homeworkQuery.refetch() }} />
      )}
      {homework.length > 0 && (
        <HomeSection title="Teme în curs"
          action={<Link to="/admin/assignments" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>Toate temele</Link>}>
          <Card className="gap-0 py-0">
            <ul className="divide-y divide-border">
              {homework.map((a) => (
                <HomeRow key={a.id} testId="class-homework" icon={ClipboardList} title={a.quizTitle}
                  line={`${a.done} / ${a.enrolled} predate · termen ${dueCountdown(a.dueAt, loadedAt)}`}
                  to={`/admin/assignments?open=${a.id}`} action="Vezi cine a predat" />
              ))}
            </ul>
          </Card>
        </HomeSection>
      )}

      <HomeSection title="Elevii clasei">
        {reviewQuery.isPending && <LoadingCards />}
        {reviewQuery.error !== null && !students && (
          <PageRetryContext.Provider value={() => void reviewQuery.refetch()}>
            <ErrorState message={errorMessage(reviewQuery.error)} kind="server" />
          </PageRetryContext.Provider>
        )}
        {students?.length === 0 && <EmptyState text={EMPTY.teacher.noStudents} />}
        {students && students.length > 0 && (
          <Card className="py-0">
            <CardContent className="p-0">
              <DataTable label="Elevii clasei">
                <thead>
                  <tr>
                    <Th>Elev</Th>
                    <Th numeric>Ultima notă</Th>
                    <Th numeric>Recapitulare azi</Th>
                    <Th numeric>Seria</Th>
                  </tr>
                </thead>
                <tbody>
                  {students.map((s) => {
                    const grade = grades.get(s.studentId) ?? null
                    const due = s.doneToday + s.remainingToday
                    return (
                      <Tr key={s.studentId}>
                        <Th scope="row">
                          <Link to={`/admin/students/${s.studentId}`} className="hover:underline">{s.fullName}</Link>
                        </Th>
                        <Td numeric>
                          {grade === null ? '—' : <span className={cn('font-semibold', GRADE_TEXT[gradeBand(grade)])}>{formatGrade(grade)}</span>}
                        </Td>
                        <Td numeric className={s.remainingToday === 0 && s.doneToday > 0 ? 'text-success-foreground' : undefined}>
                          {due === 0 ? '—' : `${s.doneToday} / ${due}`}
                        </Td>
                        <Td numeric>{s.streak === 0 ? '—' : roCount(s.streak, 'zi', 'zile')}</Td>
                      </Tr>
                    )
                  })}
                </tbody>
              </DataTable>
            </CardContent>
          </Card>
        )}
      </HomeSection>

      <HomeSection title="Pentru clasă">
        <Card>
          <CardContent className="space-y-4 py-4">
            <ClassAnnouncements classId={id} />
            <div className="border-t pt-4">
              <LeaderboardSwitch classId={id} />
            </div>
          </CardContent>
        </Card>
      </HomeSection>

      {dialog === 'invite' && schoolClass && <ClassInviteDialog open schoolClass={schoolClass} onClose={() => setDialog(null)} />}
      {dialog === 'ticket' && <ExitTicketDialog classId={id} onClose={() => setDialog(null)} />}
      {dialog === 'enroll' && schoolClass && (
        <EnrollDialog open schoolClass={schoolClass} onClose={() => { setDialog(null); void refresh(queryKeys.classes.all) }} />
      )}
    </Page>
  )
}
