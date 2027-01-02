import { Page } from '@/components/Page'
import { useEffect, useRef, useState } from 'react'
import { LoadFailed } from '@/components/LoadFailed'
import { EmptyState } from '@/components/EmptyState'
import { EMPTY } from '@/lib/emptyStates'
import { useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { ErrorState } from '@/components/ErrorState'
import {
  createAssignments,
  deleteAssignment,
  getAssignmentStatus,
  publishAndAssign,
  rescheduleAssignment,
  setAssignmentOverride,
  setAssignmentRelease,
  type AssignmentStudentStatus,
  type AssignmentSummary,
} from '@/lib/api'
import { DifferentiatedHomeworkDialog } from '@/components/DifferentiatedHomeworkDialog'
import { DifferentiatedSection } from '@/components/DifferentiatedSection'
import { earlierNote } from '@/lib/earlierQuestions'
import { errorMessage } from '@/lib/errors'
import { formatDate, roCount } from '@/lib/format'
import { PageHeader } from '@/components/PageHeader'
import { FilterBar, FilterSelect, NoMatches } from '@/components/FilterBar'
import { FILTER_FROM, matchesQuery } from '@/lib/search'
import { useConfirm } from '@/components/useConfirm'
import { AssignmentCard } from '@/components/assignments/AssignmentCard'
import { AssignmentDialog } from '@/components/assignments/AssignmentDialog'
import { ReleaseDialog } from '@/components/assignments/ReleaseDialog'
import { SelectionBar } from '@/components/SelectionBar'
import { useSelection } from '@/lib/useSelection'
import { useStudentExceptions } from '@/lib/useStudentExceptions'
import { TestsTabs } from '@/components/TestsTabs'
import { LoadingCards } from '@/components/LoadingCards'
import { useAssignments, useClasses, useDifferentiated, useQuizzes, useRefresh } from '@/lib/queries'
import { queryKeys } from '@/lib/queryKeys'
import { StaleNote } from '@/components/StaleNote'

/** The teacher's homework page: assign a quiz to a class with a deadline, see who handed in, move or remove it. */
export function AdminAssignmentsPage() {
  const { confirm, dialog: confirmDialog } = useConfirm()
  // From the query cache (lib/queries), each list on its own, so one failed request (tests, classes, differentiated)
  // never hides the homework list.
  const refresh = useRefresh()
  const assignmentsQuery = useAssignments()
  const list = assignmentsQuery.data
  const assignments = list ?? []
  const [mountedAt] = useState(() => Date.now())
  // the „in 3 days” labels count from the moment the list was loaded
  const now = assignmentsQuery.dataUpdatedAt || mountedAt
  const loading = assignmentsQuery.isPending
  const loadError = assignmentsQuery.error && !list ? errorMessage(assignmentsQuery.error) : null
  const stale = assignmentsQuery.error !== null && list !== undefined

  const differentiatedQuery = useDifferentiated() // 7.2
  const quizzesQuery = useQuizzes()
  // Neither the homework nor the tests of a class in the archive: nobody is there to hand anything in.
  const differentiated = (differentiatedQuery.data ?? []).filter((h) => !h.classArchived)
  const quizzes = (quizzesQuery.data ?? []).filter((q) => !q.classArchived)
  const classesQuery = useClasses()
  const classes = classesQuery.data ?? []
  const extrasFailed = [differentiatedQuery, quizzesQuery, classesQuery].find((q) => q.error !== null)
  const extrasError = extrasFailed ? errorMessage(extrasFailed.error) : null
  const reloadExtras = () => {
    void differentiatedQuery.refetch()
    void quizzesQuery.refetch()
    void classesQuery.refetch()
  }

  const [differentiating, setDifferentiating] = useState(false)
  const [query, setQuery] = useState('')
  const [stateFilter, setStateFilter] = useState('')
  const [classFilter, setClassFilter] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [searchParams, setSearchParams] = useSearchParams()
  const preselectedQuizId = Number(searchParams.get('quizId')) || null // set by "Dă ca temă" on the quiz list
  const [creating, setCreating] = useState(preselectedQuizId !== null) // arriving from "Dă ca temă" opens the dialog
  const [moving, setMoving] = useState<AssignmentSummary | null>(null)
  const [releasing, setReleasing] = useState<AssignmentSummary | null>(null) // "Mută data apariției"
  const [openId, setOpenId] = useState<number | null>(null)
  // Homeworks ticked on the left, for one delete of several.
  const selection = useSelection()
  const [status, setStatus] = useState<AssignmentStudentStatus[] | null>(null)
  const [notice, setNotice] = useState<string | null>(null) // "✓ Tema … a fost dată …" after a change
  const preselectedQuiz = quizzes.find((q) => q.id === preselectedQuizId)
  const linkedId = Number(searchParams.get('open')) || null // a deadline on Acasă opens its hand-in list
  const openedForRef = useRef<number | null>(null)

  useEffect(() => {
    if (!linkedId || !list || openedForRef.current === linkedId) return
    const linked = list.find((a) => a.id === linkedId)
    if (!linked) return
    openedForRef.current = linkedId
    getAssignmentStatus(linked.id)
      .then((rows) => {
        setStatus(rows)
        setOpenId(linked.id)
        // A long list would leave the opened homework below the fold.
        requestAnimationFrame(() => document.getElementById(`assignment-${linked.id}`)?.scrollIntoView?.({ block: 'start' }))
      })
      .catch((e) => setError(errorMessage(e)))
  }, [linkedId, list])

  const reload = () => refresh(queryKeys.assignments.list(), queryKeys.assignments.differentiated())
  const exceptions = useStudentExceptions({ quizzes, onStatus: setStatus, onDone: setNotice, onError: setError, reload })
  const movingFor = exceptions.movingFor

  async function toggleStatus(a: AssignmentSummary) {
    if (openId === a.id) {
      setOpenId(null)
      return
    }
    setError(null)
    try {
      setStatus(await getAssignmentStatus(a.id))
      setOpenId(a.id)
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  /** A scheduled homework given to its students right away. */
  async function releaseNow(a: AssignmentSummary) {
    setError(null)
    try {
      await setAssignmentRelease(a.id, null)
      setNotice(`Tema „${a.quizTitle}” e acum vizibilă pentru ${a.schoolClassName}.`)
      await reload()
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  async function remove(a: AssignmentSummary) {
    const yes = await confirm({
      title: `Ștergi tema „${a.quizTitle}”?`,
      body: `Tema dispare pentru ${a.schoolClassName}. Lucrările deja predate rămân.`,
      confirmLabel: 'Șterge',
      destructive: true,
    })
    if (!yes) return
    setError(null)
    try {
      await deleteAssignment(a.id)
      if (openId === a.id) setOpenId(null)
      await reload()
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  const filtering = query.trim() !== '' || stateFilter !== '' || classFilter !== ''
  const classNames = [...new Set(assignments.map((a) => a.schoolClassName))]
    .sort((a, b) => a.localeCompare(b, 'ro', { numeric: true }))
  // 7.2: a differentiated homework's per-student homeworks show as its one card (unless opened from a link)
  const folded = new Set(differentiated.flatMap((h) => h.assignmentIds))
  const visibleAssignments = assignments.filter((a) =>
    (!folded.has(a.id) || a.id === linkedId)
    && matchesQuery(query, a.quizTitle, a.schoolClassName)
    && (stateFilter === '' || (stateFilter === 'overdue') === a.overdue)
    && (classFilter === '' || a.schoolClassName === classFilter))
  // Only the ticked homeworks the filters still show: a hidden one is never deleted unseen.
  const selectedAssignments = visibleAssignments.filter((a) => selection.has(a.id))

  async function removeSelected() {
    const chosen = selectedAssignments
    if (chosen.length === 0) return
    const yes = await confirm({
      title: `Ștergi ${roCount(chosen.length, 'temă', 'teme')}?`,
      body: (
        <>
          <ul className="mb-2 list-disc pl-5">{chosen.map((a) => <li key={a.id}>{a.quizTitle} · {a.schoolClassName}</li>)}</ul>
          Temele dispar pentru elevi. Lucrările deja predate rămân.
        </>
      ),
      confirmLabel: 'Șterge',
      destructive: true,
    })
    if (!yes) return
    setError(null)
    const failures: string[] = []
    for (const a of chosen) {
      try {
        await deleteAssignment(a.id)
        if (openId === a.id) setOpenId(null)
      } catch (e) {
        failures.push(`${a.quizTitle} · ${a.schoolClassName}: ${errorMessage(e)}`)
      }
    }
    selection.clear()
    if (failures.length > 0) setError(failures.join(' · '))
    await reload()
  }

  const clearFilters = () => {
    setQuery('')
    setStateFilter('')
    setClassFilter('')
  }

  return (
    <>
      <Page width="work">
        {confirmDialog}
        <PageHeader
          title="Teme"
          description="Dai un test publicat unei clase, cu un termen. Vezi cine a predat, cine întârzie și cine nu a început."
          actions={(
            <>
              <Button variant="outline" onClick={() => setDifferentiating(true)}>Temă diferențiată</Button>
              <Button onClick={() => setCreating(true)} data-testid="assignment-new">Dă o temă</Button>
            </>
          )}
        />
        <TestsTabs current="assignments" />

        {notice && (
          <p role="status" className="rounded-lg border border-success/40 bg-success-soft px-3 py-2 text-sm text-success-foreground">
            ✓ {notice}
          </p>
        )}
        {loadError && <ErrorState message={loadError} />}
        {stale && <StaleNote onRetry={() => void assignmentsQuery.refetch()} />}
        {extrasError && <LoadFailed message={extrasError} onRetry={reloadExtras} />}
        {error && <p className="text-sm text-destructive">{error}</p>}
        {loading && <LoadingCards />}
        {!loading && !loadError && assignments.length === 0 && (
          <EmptyState text={EMPTY.teacher.noAssignments} />
        )}
        {assignments.length >= FILTER_FROM && (
          <FilterBar
            label="Caută temă sau clasă"
            search={query}
            onSearch={setQuery}
            active={filtering}
            onClear={clearFilters}
            shown={visibleAssignments.length}
            total={assignments.length}
          >
            <FilterSelect
              label="Termen"
              value={stateFilter}
              onChange={setStateFilter}
              options={[{ value: '', label: 'Toate' }, { value: 'open', label: 'Deschise' }, { value: 'overdue', label: 'Cu termen depășit' }]}
            />
            {classNames.length > 1 && (
              <FilterSelect
                label="Clasa"
                value={classFilter}
                onChange={setClassFilter}
                options={[{ value: '', label: 'Toate clasele' }, ...classNames.map((name) => ({ value: name, label: name }))]}
              />
            )}
          </FilterBar>
        )}
        <DifferentiatedSection homeworks={differentiated} now={now} />
        {filtering && assignments.length > 0 && visibleAssignments.length === 0 && <NoMatches onClear={clearFilters} />}

        {visibleAssignments.length > 0 && (
          <SelectionBar
            visible={visibleAssignments.map((a) => a.id)}
            selection={selection}
            counted={(n) => roCount(n, 'temă selectată', 'teme selectate')}
            onDelete={() => void removeSelected()}
          />
        )}
        {visibleAssignments.map((a) => (
          <AssignmentCard
            key={a.id}
            assignment={a}
            now={now}
            selected={selection.has(a.id)}
            onToggle={() => selection.toggle(a.id)}
            status={openId === a.id ? status : null}
            onToggleStatus={() => void toggleStatus(a)}
            menu={[
              ...(a.availableFrom
                ? [
                    { label: 'Dă-o acum', onClick: () => void releaseNow(a) },
                    { label: 'Mută data apariției', onClick: () => setReleasing(a) },
                  ]
                : []),
              { label: 'Schimbă termenul', onClick: () => setMoving(a) },
              { label: 'Șterge tema', destructive: true, onClick: () => void remove(a) },
            ]}
            actionsFor={(s) => exceptions.actionsFor(a, s)}
          />
        ))}
      </Page>

      {creating && (preselectedQuizId === null || preselectedQuiz) && (
        <AssignmentDialog
          open
          mode="create"
          quizzes={quizzes}
          classes={classes}
          initialQuizId={preselectedQuizId}
          initialClassId={preselectedQuiz?.schoolClassId ?? null} // a quiz reserved for a class can only go to that class
          onClose={() => {
            setCreating(false)
            if (preselectedQuizId) setSearchParams({}, { replace: true })
          }}
          onSubmit={async ({ earlierItemIds, ...input }) => {
            const { quizId, schoolClassIds, dueAt, availableFrom } = input
            const created = earlierItemIds.length > 0
              ? [await publishAndAssign(quizId, { schoolClassId: schoolClassIds[0], dueAt, availableFrom, earlierItemIds })]
              : await createAssignments(input)
            const [first] = created
            const appears = first.availableFrom ? ` Elevii o văd de la ${formatDate(first.availableFrom)}.` : ''
            setNotice((created.length === 1
              ? `Tema „${first.quizTitle}” a fost dată clasei ${first.schoolClassName}, termen ${formatDate(first.dueAt)}.`
              : `Tema „${first.quizTitle}” a fost dată claselor ${created.map((a) => a.schoolClassName).join(', ')}, termen ${formatDate(first.dueAt)}.`)
              + appears + earlierNote(earlierItemIds.length))
            await reload()
          }}
        />
      )}
      {differentiating && (
        <DifferentiatedHomeworkDialog
          classes={classes}
          onClose={() => setDifferentiating(false)}
          onCreated={async ({ students, title, className }) => {
            setNotice(`Tema diferențiată „${title}” a fost dată clasei ${className}: câte un test pentru ${roCount(students, 'elev', 'elevi')}.`)
            await reload()
          }}
        />
      )}
      {movingFor && (
        <AssignmentDialog
          open
          mode="reschedule"
          studentName={movingFor.student.fullName}
          currentDueAt={movingFor.student.ownDueAt ?? movingFor.assignment.dueAt}
          onClose={() => exceptions.setMovingFor(null)}
          onSubmit={async (input) => {
            const { assignment, student } = movingFor
            // Through the dialog's own error line: a refused date keeps the dialog open.
            setStatus(await setAssignmentOverride(assignment.id, student.studentId, { dueAt: input.dueAt, excused: student.excused }))
            setNotice(`${student.fullName} are termen propriu: ${formatDate(input.dueAt)}.`)
            await reload()
          }}
        />
      )}
      {releasing && (
        <ReleaseDialog
          assignment={releasing}
          onClose={() => setReleasing(null)}
          onSaved={async (moved) => {
            setNotice(`Tema „${moved.quizTitle}” apare elevilor la ${formatDate(moved.availableFrom ?? moved.dueAt)}.`)
            await reload()
          }}
        />
      )}
      {moving && (
        <AssignmentDialog
          open
          mode="reschedule"
          currentDueAt={moving.dueAt}
          onClose={() => setMoving(null)}
          onSubmit={async (input) => {
            const moved = await rescheduleAssignment(moving.id, input.dueAt)
            setNotice(`Termenul temei „${moved.quizTitle}” e acum ${formatDate(moved.dueAt)}.`)
            await reload()
          }}
        />
      )}
    </>
  )
}
