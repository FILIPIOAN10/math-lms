import { useState } from 'react'
import { Link } from 'react-router-dom'
import { DataTable, Td, Th, Tr } from '@/components/DataTable'
import { ErrorState } from '@/components/ErrorState'
import { GradebookExportDialog } from '@/components/GradebookExportDialog'
import { LoadingCards } from '@/components/LoadingCards'
import { Page } from '@/components/Page'
import { PageHeader } from '@/components/PageHeader'
import { HomeSection } from '@/components/home/HomeBits'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { restoreClass, type ClassGradebook, type SchoolClass } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { formatDay, roCount } from '@/lib/format'
import { formatGrade, GRADE_TEXT, gradeBand } from '@/lib/grades'
import { PageRetryContext } from '@/lib/pageRetry'
import { useArchivedClasses, useClassGradebook, useClassSummaries, useRefresh } from '@/lib/queries'
import { queryKeys } from '@/lib/queryKeys'
import { managesClass } from '@/lib/school'
import { dayOfEndedYear } from '@/lib/schoolYear'
import { toast } from '@/lib/toast'
import { cn } from '@/lib/utils'

/** The page of a class that cannot be shown, with the way back to the others. */
export function ClassProblem({ message }: { message: string }) {
  return (
    <Page width="work">
      <PageHeader title="Clasă" breadcrumbs={[{ label: 'Clase', to: '/admin/content' }, { label: 'Clasă' }]} />
      <ErrorState message={message} />
    </Page>
  )
}

/** The page of a class that is not among this year's: the one in the archive, or none the teacher may see. */
export function ArchivedClass({ id }: { id: number }) {
  const query = useArchivedClasses()
  const schoolClass = query.data?.find((c) => c.id === id)
  if (schoolClass) return <Gradebook schoolClass={schoolClass} />
  if (query.isPending) return <Page width="work"><LoadingCards /></Page>
  return <ClassProblem message={query.data ? 'Clasa nu există sau nu e a ta.' : errorMessage(query.error)} />
}

/** A class of a past year: its gradebook, to read and to download. Everything else of it waits until it is taken out. */
function Gradebook({ schoolClass }: { schoolClass: SchoolClass }) {
  const refresh = useRefresh()
  const gradebook = useClassGradebook(schoolClass.id)
  const managed = managesClass(useClassSummaries().data?.find((row) => row.classId === schoolClass.id))
  const [exporting, setExporting] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const archivedAt = schoolClass.archivedAt ?? null

  async function restore() {
    setError(null)
    setBusy(true)
    try {
      const restored = await restoreClass(schoolClass.id)
      toast({ message: `„${restored.name}” e din nou între clasele tale, iar elevii ei o văd.`, tone: 'success' })
      await refresh(queryKeys.classes.list()) // first: the class's own page takes over from here
      await refresh(queryKeys.classes.all)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Page width="wide">
      <PageHeader
        title={schoolClass.name}
        description={[
          gradebook.data && roCount(gradebook.data.students.length, 'elev', 'elevi'),
          `în arhivă din ${formatDay(archivedAt)}: se poate doar citi, iar elevii nu o mai văd`,
        ].filter(Boolean).join(' · ')}
        breadcrumbs={[{ label: 'Clase', to: '/admin/content' }, { label: schoolClass.name }]}
        actions={
          <>
            {managed && <Button variant="outline" disabled={busy} onClick={() => void restore()}>Scoate din arhivă</Button>}
            <Button onClick={() => setExporting(true)}>Descarcă notele</Button>
          </>
        }
      />
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

      <HomeSection title="Catalogul">
        {gradebook.isPending && <LoadingCards />}
        {gradebook.error !== null && !gradebook.data && (
          <PageRetryContext.Provider value={() => void gradebook.refetch()}>
            <ErrorState message={errorMessage(gradebook.error)} kind="server" />
          </PageRetryContext.Provider>
        )}
        {gradebook.data && <GradeTable book={gradebook.data} />}
      </HomeSection>

      {exporting && (
        <GradebookExportDialog open onClose={() => setExporting(false)} classId={schoolClass.id} className={schoolClass.name}
                               today={dayOfEndedYear(archivedAt)} initialPeriod="all" />
      )}
    </Page>
  )
}

const Grade = ({ value }: { value: number | null }) =>
  value === null ? '—' : <span className={cn('font-semibold', GRADE_TEXT[gradeBand(value)])}>{formatGrade(value)}</span>

function GradeTable({ book }: { book: ClassGradebook }) {
  if (book.students.length === 0) return <p className="text-sm text-muted-foreground">Clasa nu avea niciun elev.</p>
  return (
    <>
      {book.tests.length === 0 && <p className="text-sm text-muted-foreground">Clasa nu are nicio notă.</p>}
      <Card className="py-0">
        <CardContent className="p-0">
          <DataTable label="Catalogul clasei">
            <thead>
              <tr>
                <Th>Elev</Th>
                <Th numeric>Media</Th>
                {book.tests.map((t) => (
                  <Th key={t.quizId} numeric>
                    <Link to={`/admin/quizzes/${t.quizId}/stats`} title={t.title}
                          className="inline-block max-w-36 truncate align-middle hover:underline">{t.title}</Link>
                  </Th>
                ))}
              </tr>
            </thead>
            <tbody>
              {book.students.map((s) => (
                <Tr key={s.studentId}>
                  <Th scope="row">{s.fullName}</Th>
                  <Td numeric><Grade value={s.average} /></Td>
                  {book.tests.map((t, i) => (
                    <Td key={t.quizId} numeric>
                      <Grade value={s.grades[i] ?? null} />
                      {s.corrected?.[i] != null && (
                        <span className="block text-xs text-muted-foreground">cu corecturi {formatGrade(s.corrected[i])}</span>
                      )}
                    </Td>
                  ))}
                </Tr>
              ))}
            </tbody>
          </DataTable>
        </CardContent>
      </Card>
    </>
  )
}
