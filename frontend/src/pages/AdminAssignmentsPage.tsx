import { Page } from '@/components/Page'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { LoadFailed } from '@/components/LoadFailed'
import { EmptyState } from '@/components/EmptyState'
import { EMPTY } from '@/lib/emptyStates'
import { Link, useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { ErrorState } from '@/components/ErrorState'
import { Card, CardContent } from '@/components/ui/card'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  createAssignments,
  deleteAssignment,
  getAssignmentStatus,
  grantExtraAttempt,
  publishAndAssign,
  rescheduleAssignment,
  setAssignmentOverride,
  setAssignmentRelease,
  type AssignmentInput,
  type AssignmentState,
  type AssignmentStudentStatus,
  type AssignmentSummary,
  type QuizSummary,
  type SchoolClass,
} from '@/lib/api'
import { DifferentiatedHomeworkDialog } from '@/components/DifferentiatedHomeworkDialog'
import { DifferentiatedSection } from '@/components/DifferentiatedSection'
import { EarlierQuestions } from '@/components/EarlierQuestions'
import { useEarlierPicks } from '@/components/useEarlierPicks'
import { dueCountdown, isoToLocalInput, localInputToIso, releaseOf } from '@/lib/assignments'
import { earlierNote } from '@/lib/earlierQuestions'
import { errorMessage } from '@/lib/errors'
import { formatDate, roCount } from '@/lib/format'
import { PageHeader } from '@/components/PageHeader'
import { RowMenu } from '@/components/RowMenu'
import { FilterBar, FilterSelect, NoMatches } from '@/components/FilterBar'
import { FILTER_FROM, matchesQuery } from '@/lib/search'
import { useConfirm } from '@/components/useConfirm'
import { TestsTabs } from '@/components/TestsTabs'
import { LoadingCards } from '@/components/LoadingCards'
import { selectClass } from '@/lib/formClasses'
import { ReleaseField } from '@/components/ReleaseField'
import { useAssignments, useClasses, useDifferentiated, useQuizzes, useRefresh } from '@/lib/queries'
import { queryKeys } from '@/lib/queryKeys'
import { StaleNote } from '@/components/StaleNote'

const STATE_LABEL: Record<AssignmentState, string> = {
  NOT_STARTED: 'Neînceput',
  IN_PROGRESS: 'În lucru',
  SUBMITTED: 'Predat — în corectare',
  GRADED: 'Predat și notat',
}

type DialogProps =
  | {
      mode: 'create'; quizzes: QuizSummary[]; classes: SchoolClass[]; currentDueAt?: undefined
      initialQuizId?: number | null; initialClassId?: number | null // "Dă ca temă" from the quiz list
    }
  | {
      mode: 'reschedule'; currentDueAt: string; quizzes?: undefined; classes?: undefined
      initialQuizId?: undefined; initialClassId?: undefined
      /** One student's own deadline: "Termen pentru Ana Pop". */
      studentName?: string
    }

/** What the dialog asks for; `earlierItemIds`: older questions to ask again (only with a single class). */
type HomeworkChoice = AssignmentInput & { earlierItemIds: number[] }

/**
 * Create a homework (pick a published quiz, a class and a deadline) or just move the deadline of an existing one.
 * The deadline is checked here first so a typo is caught before the round trip; the server checks it again.
 */
export function AssignmentDialog({
  open,
  onClose,
  onSubmit,
  ...props
}: { open: boolean; onClose: () => void; onSubmit: (input: HomeworkChoice) => Promise<void> } & DialogProps) {
  const [quizId, setQuizId] = useState(props.initialQuizId ? String(props.initialQuizId) : '')
  // Several classes at once (Canvas: one assignment, several sections); with a single class it is already ticked.
  const [classIds, setClassIds] = useState<number[]>(
    props.initialClassId ? [props.initialClassId] : props.classes?.length === 1 ? [props.classes[0].id] : [],
  )
  const [due, setDue] = useState(props.mode === 'reschedule' ? isoToLocalInput(props.currentDueAt) : '')
  const [release, setRelease] = useState('') // "Programează": '' = visible now
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const create = props.mode === 'create'
  const ready = due !== '' && (!create || (quizId !== '' && classIds.length > 0))
  // A quiz reserved for one class can only go to that class.
  const reservedFor = props.quizzes?.find((q) => String(q.id) === quizId)?.schoolClassId ?? null
  const classChoices = (props.classes ?? []).filter((c) => reservedFor === null || c.id === reservedFor)
  // In the order the classes are listed, whatever order they were ticked in.
  const chosen = classChoices.map((c) => c.id).filter((id) => classIds.includes(id))
  // Each class has its own past and the test is one: only a homework for a single class can ask older questions again.
  const earlier = useEarlierPicks(quizId !== '' && chosen.length === 1 ? { classId: chosen[0], quizId: Number(quizId) } : null)

  function pickQuiz(id: string) {
    setQuizId(id)
    const reserved = props.quizzes?.find((q) => String(q.id) === id)?.schoolClassId ?? null
    if (reserved !== null) setClassIds([reserved])
  }

  function toggleClass(id: number) {
    setClassIds((prev) => (prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]))
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    const iso = localInputToIso(due)
    const nowMs = Date.now()
    if (Date.parse(iso) <= nowMs) {
      setError('Termenul trebuie să fie în viitor.')
      return
    }
    const released = releaseOf(release, iso, nowMs)
    if ('error' in released) {
      setError(released.error)
      return
    }
    setBusy(true)
    try {
      await onSubmit({
        quizId: Number(quizId), schoolClassIds: chosen, dueAt: iso, availableFrom: released.iso, earlierItemIds: earlier.ids,
      })
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={create ? 'Dă o temă' : props.studentName ? `Termen pentru ${props.studentName}` : 'Schimbă termenul'}
    >
      <form className="flex flex-col gap-4" onSubmit={submit}>
        {create && (
          <>
            <div className="flex flex-col gap-2">
              <Label htmlFor="aquiz">Test</Label>
              <select id="aquiz" className={selectClass} value={quizId} onChange={(e) => pickQuiz(e.target.value)}>
                <option value="">Alege un test publicat…</option>
                {props.quizzes.filter((q) => q.status === 'PUBLISHED').map((q) => (
                  <option key={q.id} value={q.id}>{q.title}</option>
                ))}
              </select>
            </div>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-sm font-medium">Clase</legend>
              {classChoices.map((c) => (
                <label key={c.id} className="flex min-h-11 items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="size-4"
                    checked={classIds.includes(c.id)}
                    onChange={() => toggleClass(c.id)}
                  />
                  {c.name}
                </label>
              ))}
              {reservedFor !== null && (
                <p className="text-xs text-muted-foreground">Testul ales e doar pentru această clasă.</p>
              )}
              {reservedFor === null && classChoices.length > 1 && (
                <p className="text-xs text-muted-foreground">
                  Bifează mai multe clase ca să le dai aceeași temă, cu același termen.
                </p>
              )}
            </fieldset>
          </>
        )}
        <div className="flex flex-col gap-2">
          <Label htmlFor="adue">Termen</Label>
          <Input id="adue" type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} />
          {props.mode === 'reschedule' && props.studentName ? (
            <p className="text-xs text-muted-foreground">
              Doar pentru acest elev (de exemplu după o absență). Restul clasei păstrează termenul temei. Predarea lui se
              socotește „cu întârziere” abia după termenul de aici.
            </p>
          ) : (
            <p className="text-xs text-muted-foreground">
              Termenul e „moale”: elevii pot preda și după el, dar tema apare marcată „cu întârziere”. Cu cel mult 24 de ore
              înainte, elevii care nu au predat primesc un email de reamintire (dacă notificările sunt pornite).
            </p>
          )}
        </div>
        {create && <ReleaseField id="arelease" value={release} onChange={setRelease} />}
        {create && <EarlierQuestions picks={earlier} />}
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>Anulează</Button>
          <Button type="submit" disabled={busy || !ready}>
            {!create ? 'Salvează' : classIds.length > 1 ? `Dă tema (${classIds.length} clase)` : 'Dă tema'}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}

/** "Mută data apariției": a new release moment for a homework still hidden from its students. */
function ReleaseDialog({ assignment, onClose, onSaved }: {
  assignment: AssignmentSummary
  onClose: () => void
  onSaved: (moved: AssignmentSummary) => Promise<void>
}) {
  const [value, setValue] = useState(assignment.availableFrom ? isoToLocalInput(assignment.availableFrom) : '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const released = releaseOf(value, assignment.dueAt, Date.now())
    if ('error' in released) {
      setError(released.error)
      return
    }
    setBusy(true)
    setError(null)
    try {
      await onSaved(await setAssignmentRelease(assignment.id, released.iso))
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title="Când apare tema">
      <form className="flex flex-col gap-4" onSubmit={submit}>
        <div className="flex flex-col gap-2">
          <Label htmlFor="release-at">Apare elevilor la</Label>
          <Input id="release-at" type="datetime-local" value={value} onChange={(e) => setValue(e.target.value)} />
          <p className="text-xs text-muted-foreground">Înainte de termen ({formatDate(assignment.dueAt)}).</p>
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>Anulează</Button>
          <Button type="submit" disabled={busy || value === ''}>Salvează</Button>
        </div>
      </form>
    </Dialog>
  )
}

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
  // One student's own deadline: the homework and the student whose date is being set.
  const [movingFor, setMovingFor] = useState<{ assignment: AssignmentSummary; student: AssignmentStudentStatus } | null>(null)
  const [openId, setOpenId] = useState<number | null>(null)
  // Homeworks ticked on the left, for one delete of several.
  const [selected, setSelected] = useState<Set<number>>(new Set())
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

  // one student action at a time: a second click from the menu (e.g. „+1 încercare” twice) is ignored while one runs
  const acting = useRef(false)

  /** One student's exception; the answer is the refreshed hand-in list, and the counts on the card follow. */
  async function setOverride(a: AssignmentSummary, s: AssignmentStudentStatus, dueAt: string | null, excused: boolean,
                             done: string) {
    if (acting.current) return
    acting.current = true
    setError(null)
    try {
      setStatus(await setAssignmentOverride(a.id, s.studentId, { dueAt, excused }))
      setNotice(done)
      await reload()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      acting.current = false
    }
  }

  async function grantOne(s: AssignmentStudentStatus) {
    if (s.attemptId === null || acting.current) return
    acting.current = true
    setError(null)
    try {
      const { attemptsAllowed } = await grantExtraAttempt(s.attemptId)
      setNotice(`${s.fullName} poate da testul de ${attemptsAllowed} ori (doar el/ea; restul clasei păstrează limita).`)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      acting.current = false
    }
  }

  function studentActions(a: AssignmentSummary, s: AssignmentStudentStatus) {
    const items = [
      { label: s.ownDueAt ? 'Schimbă termenul lui/ei' : 'Termen doar pentru el/ea', onClick: () => setMovingFor({ assignment: a, student: s }) },
      s.excused
        ? { label: 'Anulează scutirea', onClick: () => void setOverride(a, s, s.ownDueAt, false, `${s.fullName} are din nou tema.`) }
        : { label: 'Scutește de temă', onClick: () => void setOverride(a, s, s.ownDueAt, true, `${s.fullName} e scutit(ă) de tema „${a.quizTitle}”.`) },
    ]
    // "+1 încercare" needs a test with a limit and a paper of this student's (whoever ran out of attempts has one).
    const limited = quizzes.find((q) => q.id === a.quizId)?.maxAttempts != null
    if (limited && s.attemptId !== null && (s.state === 'SUBMITTED' || s.state === 'GRADED')) {
      items.push({ label: '+1 încercare', onClick: () => void grantOne(s) })
    }
    if (s.ownDueAt && !s.excused) {
      items.push({ label: 'Înapoi la termenul clasei', onClick: () => void setOverride(a, s, null, false, `${s.fullName} are din nou termenul clasei.`) })
    }
    return items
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
  const selectedAssignments = visibleAssignments.filter((a) => selected.has(a.id))
  const allSelected = visibleAssignments.length > 0 && selectedAssignments.length === visibleAssignments.length
  const toggleSelected = (id: number) => setSelected((old) => {
    const next = new Set(old)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    return next
  })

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
    setSelected(new Set())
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
          <p role="status" className="rounded-lg border border-success/40 bg-success/10 px-3 py-2 text-sm text-success-foreground">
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
          <div className="flex min-h-9 flex-wrap items-center gap-3 px-4 text-sm">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                className="size-4 accent-primary"
                checked={allSelected}
                onChange={() => setSelected(allSelected ? new Set() : new Set(visibleAssignments.map((a) => a.id)))}
              />
              <span>Selectează toate</span>
            </label>
            {selectedAssignments.length > 0 && (
              <>
                <span className="text-muted-foreground">{roCount(selectedAssignments.length, 'temă selectată', 'teme selectate')}</span>
                <Button size="sm" variant="destructive" onClick={() => void removeSelected()}>Șterge selectate</Button>
                <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Deselectează</Button>
              </>
            )}
          </div>
        )}
        {visibleAssignments.map((a) => (
          <Card key={a.id} id={`assignment-${a.id}`} className="scroll-mt-20">
            <CardContent data-testid="assignment-row" className="space-y-3 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 items-start gap-3">
                <input
                  type="checkbox"
                  aria-label={`Selectează ${a.quizTitle} · ${a.schoolClassName}`}
                  className="mt-1 size-4 shrink-0 accent-primary"
                  checked={selected.has(a.id)}
                  onChange={() => toggleSelected(a.id)}
                />
                <div className="min-w-0">
                  <p className="truncate font-medium">
                    {a.quizTitle} <span className="font-normal text-muted-foreground">· {a.schoolClassName}</span>
                    {a.availableFrom && (
                      <span data-testid="assignment-scheduled" className="ml-2 rounded-full bg-warning/15 px-2 py-0.5 text-xs font-medium text-warning-foreground">
                        Programată · apare {formatDate(a.availableFrom)}
                      </span>
                    )}
                    {a.forStudents > 0 && (
                      <span className="ml-2 rounded-full bg-info/15 px-2 py-0.5 text-xs font-medium text-info-foreground">
                        Recuperare · doar {roCount(a.forStudents, 'elev', 'elevi')}
                      </span>
                    )}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    Termen: {formatDate(a.dueAt)} ({dueCountdown(a.dueAt, now)})
                    {a.overdue && <span className="ml-2 font-medium text-destructive">termen depășit</span>}
                  </p>
                  <p className="text-sm" data-testid="assignment-counts">
                    Predate {a.done}/{a.enrolled}
                    {a.late > 0 && <> · cu întârziere {a.late}</>}
                    {a.inProgress > 0 && <> · în lucru {a.inProgress}</>}
                    {a.notStarted > 0 && <> · neîncepute {a.notStarted}</>}
                    {a.excused > 0 && <> · scutiți {a.excused}</>}
                  </p>
                </div>
                </div>
                <div className="flex items-center gap-2">
                  <Button size="sm" variant="outline" onClick={() => toggleStatus(a)}>
                    {openId === a.id ? 'Ascunde' : 'Cine a predat'}
                  </Button>
                  <RowMenu
                    label={`Mai multe acțiuni pentru ${a.quizTitle}`}
                    items={[
                      ...(a.availableFrom
                        ? [
                            { label: 'Dă-o acum', onClick: () => void releaseNow(a) },
                            { label: 'Mută data apariției', onClick: () => setReleasing(a) },
                          ]
                        : []),
                      { label: 'Schimbă termenul', onClick: () => setMoving(a) },
                      { label: 'Șterge tema', destructive: true, onClick: () => void remove(a) },
                    ]}
                  />
                </div>
              </div>

              {openId === a.id && status && (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm" data-testid="assignment-status">
                    <thead className="text-left text-muted-foreground">
                      <tr><th className="py-1">Elev</th><th>Stare</th><th>Predat</th><th>Notă</th><th><span className="sr-only">Excepții</span></th></tr>
                    </thead>
                    <tbody>
                      {status.map((s) => (
                        <tr key={s.studentId} className="border-t">
                          <td className="py-1">
                            <Link to={`/admin/students/${s.studentId}`} className="hover:underline">{s.fullName}</Link>
                            {s.ownDueAt && !s.excused && (
                              <span data-testid="own-due" className="block text-xs text-muted-foreground">
                                termen propriu: {formatDate(s.ownDueAt)}
                              </span>
                            )}
                          </td>
                          <td>{s.excused ? <span className="font-medium text-info-foreground">Scutit</span> : STATE_LABEL[s.state]}</td>
                          <td>
                            {s.submittedAt ? formatDate(s.submittedAt) : '—'}
                            {s.late && <span className="ml-1 text-warning-foreground">(cu întârziere)</span>}
                          </td>
                          <td>{s.score ?? '—'}</td>
                          <td className="text-right">
                            <RowMenu label={`Excepții pentru ${s.fullName}`} items={studentActions(a, s)} />
                          </td>
                        </tr>
                      ))}
                      {status.length === 0 && (
                        <tr><td colSpan={5} className="py-2 text-muted-foreground">Niciun elev înscris în această clasă.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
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
          onClose={() => setMovingFor(null)}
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
