import { Page } from '@/components/Page'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { LoadFailed } from '@/components/LoadFailed'
import { EmptyState } from '@/components/EmptyState'
import { EMPTY } from '@/lib/emptyStates'
import { MathContent } from '@/components/MathContent'
import { ErrorState } from '@/components/ErrorState'
import { Link, useNavigate } from 'react-router-dom'
import { ChapterQuizDialog } from '@/components/ChapterQuizDialog'
import { ClassInviteDialog } from '@/components/ClassInviteDialog'
import { RowMenu, type RowMenuItem } from '@/components/RowMenu'
import { ClassTeachersDialog } from '@/components/ClassTeachersDialog'
import { SimulationSettingsDialog } from '@/components/SimulationSettingsDialog'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useAuth } from '@/context/AuthContext'
import {
  assignClassTeacher,
  createBook,
  createChapter,
  createClass,
  createExercise,
  deleteBook,
  deleteChapter,
  attemptsInProgress,
  classContents,
  deleteClass,
  deleteExercise,
  enrollStudent,
  listActiveUsers,
  listBooks,
  listChapters,
  listExercises,
  listRoster,
  moveChapter,
  unenroll,
  updateBook,
  updateChapter,
  updateClass,
  updateExercise,
  type AdminUserSummary,
  type Book,
  type Chapter,
  type ClassSummary,
  type Difficulty,
  type Enrollment,
  type Exercise,
  type SchoolClass,
} from '@/lib/api'
import { useActiveUsers, useClassSummaries, useClasses, useRefresh } from '@/lib/queries'
import { queryKeys } from '@/lib/queryKeys'
import { PageHeader } from '@/components/PageHeader'
import { useConfirm } from '@/components/useConfirm'
import { errorMessage } from '@/lib/errors'
import { roCount } from '@/lib/format'
import { formatGrade, GRADE_TEXT, gradeBand } from '@/lib/grades'
import { cn } from '@/lib/utils'
import { LoadingCards } from '@/components/LoadingCards'
import { selectClass } from '@/lib/formClasses'

const DIFFICULTIES: Difficulty[] = ['EASY', 'MEDIUM', 'HARD']

/** Create/edit dialog for a class, book or chapter (name/title + optional description). */
function TitleDescriptionDialog({
  open,
  onClose,
  heading,
  nameLabel,
  initialName,
  initialDescription,
  onSubmit,
}: {
  open: boolean
  onClose: () => void
  heading: string
  nameLabel: string
  initialName: string
  initialDescription: string
  onSubmit: (name: string, description: string | null) => Promise<void>
}) {
  const [name, setName] = useState(initialName)
  const [description, setDescription] = useState(initialDescription)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      await onSubmit(name.trim(), description.trim() || null)
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()} title={heading}>
      <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
        <div className="flex flex-col gap-2">
          <Label htmlFor="name">{nameLabel}</Label>
          <Input id="name" value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="description">Descriere (opțional)</Label>
          <Textarea id="description" value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            Anulează
          </Button>
          <Button type="submit" disabled={busy || name.trim() === ''}>
            {busy ? 'Se salvează…' : 'Salvează'}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}

/** Create/edit dialog for an exercise (statement/solution LaTeX + difficulty). */
function ExerciseDialog({
  open,
  onClose,
  initial,
  onSubmit,
}: {
  open: boolean
  onClose: () => void
  initial: Exercise | null
  onSubmit: (input: { statement: string; solution: string | null; difficulty: Difficulty | null }) => Promise<void>
}) {
  const [statement, setStatement] = useState(initial?.statement ?? '')
  const [solution, setSolution] = useState(initial?.solution ?? '')
  const [difficulty, setDifficulty] = useState<Difficulty | ''>(initial?.difficulty ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      await onSubmit({
        statement: statement.trim(),
        solution: solution.trim() || null,
        difficulty: difficulty === '' ? null : difficulty,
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
      title={initial ? 'Editează exercițiul' : 'Adaugă exercițiu'}
      description="Enunțul și soluția pot conține LaTeX între $…$ sau $$…$$."
    >
      <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
        <div className="flex flex-col gap-2">
          <Label htmlFor="statement">Enunț</Label>
          <Textarea id="statement" value={statement} onChange={(e) => setStatement(e.target.value)} required autoFocus />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="solution">Soluție (opțional)</Label>
          <Textarea id="solution" value={solution} onChange={(e) => setSolution(e.target.value)} />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="difficulty">Dificultate</Label>
          <select
            id="difficulty"
            className={selectClass}
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value as Difficulty | '')}
          >
            <option value="">— nespecificată —</option>
            {DIFFICULTIES.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            Anulează
          </Button>
          <Button type="submit" disabled={busy || statement.trim() === ''}>
            {busy ? 'Se salvează…' : 'Salvează'}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}

/** Roster management for one class: list enrolled students, add, remove. */
function EnrollDialog({ open, onClose, schoolClass }: { open: boolean; onClose: () => void; schoolClass: SchoolClass }) {
  const [roster, setRoster] = useState<Enrollment[]>([])
  const [students, setStudents] = useState<AdminUserSummary[]>([])
  const [picked, setPicked] = useState<Set<number>>(new Set())
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    Promise.all([listRoster(schoolClass.id), listActiveUsers('STUDENT')])
      .then(([r, s]) => {
        setRoster(r)
        setStudents(s)
      })
      .catch((e) => setError(errorMessage(e)))
  }, [schoolClass.id])

  const enrolledIds = new Set(roster.map((r) => r.studentId))
  const candidates = students.filter((s) => !enrolledIds.has(s.id))

  function toggle(id: number) {
    setPicked((prev) => {
      const next = new Set(prev)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }

  /** One request per student, in order; one that fails does not stop the others, and is reported by name. */
  async function addPicked() {
    setError(null)
    setBusy(true)
    const failures: string[] = []
    for (const id of picked) {
      try {
        const created = await enrollStudent(schoolClass.id, id)
        setRoster((prev) => [...prev, created])
      } catch (e) {
        failures.push(`${students.find((s) => s.id === id)?.fullName ?? id}: ${errorMessage(e)}`)
      }
    }
    setPicked(new Set())
    setBusy(false)
    if (failures.length > 0) setError(failures.join(' · '))
  }

  async function remove(enrollmentId: number) {
    setError(null)
    try {
      await unenroll(enrollmentId)
      setRoster((prev) => prev.filter((r) => r.id !== enrollmentId))
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()} title={`Elevi — ${schoolClass.name}`}>
      <div className="space-y-4">
        {candidates.length === 0 ? (
          <p className="text-sm text-muted-foreground">Toți elevii activi sunt deja în această clasă.</p>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium">Adaugă elevi</span>
              <button
                type="button"
                className="text-muted-foreground hover:text-foreground hover:underline"
                onClick={() => setPicked(picked.size === candidates.length ? new Set() : new Set(candidates.map((s) => s.id)))}
              >
                {picked.size === candidates.length ? 'Deselectează tot' : 'Selectează tot'}
              </button>
            </div>
            <ul className="max-h-48 divide-y divide-border overflow-y-auto rounded-lg border border-border">
              {candidates.map((s) => (
                <li key={s.id}>
                  <label className="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm">
                    <input type="checkbox" checked={picked.has(s.id)} disabled={busy} onChange={() => toggle(s.id)} />
                    {s.fullName} <span className="text-muted-foreground">({s.email})</span>
                  </label>
                </li>
              ))}
            </ul>
            <Button onClick={addPicked} disabled={busy || picked.size === 0}>
              {busy ? 'Se adaugă…' : `Adaugă selectații (${picked.size})`}
            </Button>
          </div>
        )}

        {error && <p className="text-sm text-destructive">{error}</p>}

        {roster.length === 0 ? (
          <EmptyState text={EMPTY.teacher.noStudents} inline />
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {roster.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                <span>
                  <Link to={`/admin/students/${r.studentId}`} className="hover:underline">{r.studentName}</Link>{' '}
                  <span className="text-muted-foreground">({r.studentEmail})</span>
                </span>
                <Button variant="destructive" size="xs" onClick={() => remove(r.id)}>
                  Scoate
                </Button>
              </li>
            ))}
          </ul>
        )}

        <div className="flex justify-end">
          <Button variant="outline" onClick={onClose}>
            Închide
          </Button>
        </div>
      </div>
    </Dialog>
  )
}

type Dialogs =
  | { kind: 'class'; item: SchoolClass | null }
  | { kind: 'book'; item: Book | null }
  | { kind: 'chapter'; item: Chapter | null }
  | { kind: 'exercise'; item: Exercise | null }
  | { kind: 'enroll'; schoolClass: SchoolClass }
  | { kind: 'invite'; schoolClass: SchoolClass }
  | { kind: 'teacher'; schoolClass: SchoolClass }
  | { kind: 'coteachers'; schoolClass: SchoolClass }
  | { kind: 'simulations'; schoolClass: SchoolClass }
  | { kind: 'chapterQuiz' }
  | null

export function AdminContentPage() {
  const { user } = useAuth()
  const isAdmin = user?.role === 'ADMIN'
  // The classes, their numbers and the teachers come from the query cache (lib/queries).
  const refresh = useRefresh()
  const classesQuery = useClasses()
  const classes = classesQuery.data ?? []
  const summariesQuery = useClassSummaries()
  const summaries: Record<number, ClassSummary> = Object.fromEntries(
    (summariesQuery.data ?? []).map((row) => [row.classId, row]),
  )
  const teacherQuery = useActiveUsers('TEACHER', isAdmin)
  const adminQuery = useActiveUsers('ADMIN', isAdmin)
  const teachers: AdminUserSummary[] = teacherQuery.data && adminQuery.data ? [...teacherQuery.data, ...adminQuery.data] : []
  const navigate = useNavigate()
  const { confirm, dialog: confirmDialog } = useConfirm()
  // Classes ticked on the left, for one delete of several.
  const [selectedClasses, setSelectedClasses] = useState<Set<number>>(new Set())
  const [cls, setCls] = useState<SchoolClass | null>(null)
  const [books, setBooks] = useState<Book[]>([])
  const [book, setBook] = useState<Book | null>(null)
  const [chapters, setChapters] = useState<Chapter[]>([])
  const [chapter, setChapter] = useState<Chapter | null>(null)
  const [exercises, setExercises] = useState<Exercise[]>([])
  // the class's books, chapters and exercises still load on each step down (below)
  const [stepLoading, setLoading] = useState(false)
  const loading = classesQuery.isPending || stepLoading
  const [error, setError] = useState<string | null>(null)
  const [dialog, setDialog] = useState<Dialogs>(null)
  const [stepError, setLoadError] = useState<string | null>(null)
  const loadError = stepError ?? (classesQuery.error && !classesQuery.data ? errorMessage(classesQuery.error) : null)

  // the per-class numbers and the teacher list are extras: the classes still show, but the page says what is missing
  const summariesFailed = summariesQuery.error !== null
  const teachersFailed = isAdmin && (teacherQuery.error !== null || adminQuery.error !== null)
  const loadSummaries = () => summariesQuery.refetch()
  const loadTeachers = () => Promise.all([teacherQuery.refetch(), adminQuery.refetch()])


  const reloadClasses = () => refresh(queryKeys.classes.all)

  async function changeTeacher(c: SchoolClass, teacherId: number) {
    setError(null)
    try {
      await assignClassTeacher(c.id, teacherId)
      await reloadClasses()
    } catch (e) {
      setError(errorMessage(e))
    }
  }
  const reloadBooks = () => (cls ? listBooks(cls.id).then(setBooks) : Promise.resolve())
  const reloadChapters = () => (book ? listChapters(book.id).then(setChapters) : Promise.resolve())
  const reloadExercises = () => (chapter ? listExercises(chapter.id).then(setExercises) : Promise.resolve())

  // only the latest opened class/book/chapter may fill the lists: a slower earlier answer is dropped
  const latest = useRef(0)
  async function loadInto<T>(promise: Promise<T>, apply: (v: T) => void) {
    const mine = ++latest.current
    setLoadError(null)
    setLoading(true)
    try {
      const value = await promise
      if (latest.current === mine) apply(value)
    } catch (e) {
      if (latest.current === mine) setLoadError(errorMessage(e))
    } finally {
      if (latest.current === mine) setLoading(false)
    }
  }

  function openClass(c: SchoolClass) {
    setCls(c)
    setBook(null)
    setChapter(null)
    setBooks([])
    setChapters([])
    setExercises([])
    void loadInto(listBooks(c.id), setBooks)
  }
  function openBook(b: Book) {
    setBook(b)
    setChapter(null)
    setChapters([])
    setExercises([])
    void loadInto(listChapters(b.id), setChapters)
  }
  function openChapter(ch: Chapter) {
    setChapter(ch)
    setExercises([])
    void loadInto(listExercises(ch.id), setExercises)
  }

  async function removeWithConfirm(label: string, run: () => Promise<void>, reload: () => Promise<unknown>) {
    if (!(await confirm({ title: `Ștergi ${label}?`, confirmLabel: 'Șterge', destructive: true }))) return
    setError(null)
    try {
      await run()
      await reload()
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  /**
   * Deletes one class (its ⋯ menu) or several (the ticks), each after one question. A class that still has books or tests
   * is asked about a second time, naming what would go; one with a test students are writing right now, a third time.
   */
  async function removeClasses(chosen: SchoolClass[]) {
    if (chosen.length === 0) return
    const many = chosen.length > 1
    const names = <ul className="mb-2 list-disc pl-5">{chosen.map((c) => <li key={c.id}>{c.name}</li>)}</ul>
    const first = await confirm({
      title: many ? `Ștergi ${roCount(chosen.length, 'clasă', 'clase')}?` : `Ștergi clasa „${chosen[0].name}"?`,
      body: many ? names : undefined,
      confirmLabel: 'Șterge',
      destructive: true,
    })
    if (!first) return
    setError(null)
    const failures: string[] = []
    const withContents: { c: SchoolClass; books: number; quizzes: number }[] = []
    for (const c of chosen) {
      try {
        await deleteClass(c.id)
      } catch (e) {
        const contents = classContents(e)
        if (contents === null) failures.push(many ? `${c.name}: ${errorMessage(e)}` : errorMessage(e))
        else withContents.push({ c, ...contents })
      }
    }
    const beingWritten: SchoolClass[] = []
    if (withContents.length > 0) {
      const what = ({ books, quizzes }: { books: number; quizzes: number }) => [
        books > 0 ? `${roCount(books, 'carte', 'cărți')} (cu capitolele și exercițiile lor)` : null,
        quizzes > 0 ? `${roCount(quizzes, 'test', 'teste')} doar ale ei (cu notele elevilor)` : null,
      ].filter(Boolean).join(' și ')
      const single = withContents.length === 1
      const yes = await confirm({
        title: single ? `Ștergi clasa „${withContents[0].c.name}” cu tot conținutul?` : `Ștergi ${roCount(withContents.length, 'clasă', 'clase')} cu tot conținutul?`,
        body: (
          <>
            {single ? <>Clasa are {what(withContents[0])}. </> : (
              <ul className="mb-2 list-disc pl-5">{withContents.map((x) => <li key={x.c.id}>{x.c.name}: {what(x)}</li>)}</ul>
            )}
            Dacă continui, se șterg definitiv odată cu ea. Elevii rămân cu conturile lor, iar teoria (capitolele EN) nu se
            atinge. Nu se poate anula.
          </>
        ),
        confirmLabel: 'Șterge tot',
        destructive: true,
      })
      if (yes) {
        for (const { c } of withContents) {
          try {
            await deleteClass(c.id, true)
          } catch (e) {
            if (attemptsInProgress(e) !== null) beingWritten.push(c)
            else failures.push(many ? `${c.name}: ${errorMessage(e)}` : errorMessage(e))
          }
        }
      }
    }
    if (beingWritten.length > 0) {
      const yes = await confirm({
        title: beingWritten.length === 1
          ? 'Elevii lucrează chiar acum la un test al clasei. Ștergi oricum?'
          : `Elevii lucrează chiar acum la teste din ${roCount(beingWritten.length, 'clasă', 'clase')}. Le ștergi oricum?`,
        body: (
          <>
            <ul className="mb-2 list-disc pl-5">{beingWritten.map((c) => <li key={c.id}>{c.name}</li>)}</ul>
            Elevii care scriu acum nu mai pot preda: încercările lor neterminate se șterg odată cu testele.
          </>
        ),
        confirmLabel: 'Șterge oricum',
        destructive: true,
      })
      if (yes) {
        for (const c of beingWritten) {
          try {
            await deleteClass(c.id, true, true)
          } catch (e) {
            failures.push(many ? `${c.name}: ${errorMessage(e)}` : errorMessage(e))
          }
        }
      }
    }
    setSelectedClasses(new Set())
    if (failures.length > 0) setError(failures.join(' · '))
    await reloadClasses()
  }

  async function handleMoveChapter(chapterId: number, up: boolean) {
    setError(null)
    try {
      await moveChapter(chapterId, up)
      await reloadChapters()
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  const closeDialog = () => setDialog(null)

  return (
    <>
      <Page width="work">
        {confirmDialog}
        <PageHeader
          title={chapter?.title ?? book?.title ?? cls?.name ?? 'Clase'}
          description={
            chapter ? 'Exercițiile capitolului.'
              : book ? 'Capitolele cărții.'
                : cls ? 'Cărțile clasei.'
                  : 'Clasele, cu cărțile, capitolele și exercițiile lor. Deschide o clasă ca să-i adaugi cărți.'
          }
          breadcrumbs={cls ? [
            { label: 'Clase', onClick: () => { setCls(null); setBook(null); setChapter(null) } },
            { label: cls.name, onClick: () => { setBook(null); setChapter(null) } },
            ...(book ? [{ label: book.title, onClick: () => setChapter(null) }] : []),
            ...(chapter ? [{ label: chapter.title }] : []),
          ] : undefined}
          actions={
            <>
              {!cls && isAdmin && <Link to="/admin/en-chapters" className={buttonVariants({ variant: 'outline' })}>Capitole EN</Link>}
              {!cls && <Button onClick={() => setDialog({ kind: 'class', item: null })}>Adaugă clasă</Button>}
              {cls && !book && <Button onClick={() => setDialog({ kind: 'book', item: null })}>Adaugă carte</Button>}
              {book && !chapter && <Button onClick={() => setDialog({ kind: 'chapter', item: null })}>Adaugă capitol</Button>}
              {chapter && <Button onClick={() => setDialog({ kind: 'exercise', item: null })}>Adaugă exercițiu</Button>}
            </>
          }
        />

        {loadError && <ErrorState message={loadError} />}
        {!loadError && (summariesFailed || teachersFailed) && (
          <LoadFailed
            message={summariesFailed ? 'Cifrele pe clase nu s-au încărcat.' : 'Lista profesorilor nu s-a încărcat.'}
            onRetry={() => {
              if (summariesFailed) void loadSummaries()
              if (teachersFailed) void loadTeachers()
            }}
          />
        )}
        {error && <p className="text-sm text-destructive">{error}</p>}

        {loading && <LoadingCards />}

        {/* Exercises level */}
        {!loading && chapter && exercises.length > 0 && (
          <Card data-testid="chapter-quiz-cta" className="border-primary/30 bg-primary/5">
            <CardContent className="flex flex-wrap items-center justify-between gap-3 py-3">
              <p className="text-sm">
                <span className="font-medium">Fă un test din aceste exerciții.</span>{' '}
                <span className="text-muted-foreground">Alegi exercițiile, iar testul se creează pentru clasa capitolului.</span>
              </p>
              <Button size="sm" onClick={() => setDialog({ kind: 'chapterQuiz' })}>Creează test din capitol</Button>
            </CardContent>
          </Card>
        )}
        {!loading && chapter && (
          exercises.length === 0 ? <EmptyState text={EMPTY.teacher.noExercises} /> : (
            <div className="space-y-2">
              {exercises.map((ex, i) => (
                <Card key={ex.id}>
                  <CardHeader>
                    <div className="flex items-center justify-between gap-2">
                      <CardTitle className="text-base">Exercițiul {i + 1}{ex.difficulty ? ` · ${ex.difficulty}` : ''}</CardTitle>
                      <RowMenu
                        label={`Mai multe acțiuni pentru exercițiul ${i + 1}`}
                        items={[
                          { label: 'Editează', onClick: () => setDialog({ kind: 'exercise', item: ex }) },
                          { label: 'Șterge', destructive: true, onClick: () => void removeWithConfirm('acest exercițiu', () => deleteExercise(ex.id), reloadExercises) },
                        ]}
                      />
                    </div>
                  </CardHeader>
                  <CardContent>
                    <MathContent className="text-sm text-muted-foreground">{ex.statement}</MathContent>
                  </CardContent>
                </Card>
              ))}
            </div>
          )
        )}

        {/* Chapters level */}
        {!loading && book && !chapter && (
          chapters.length === 0 ? <EmptyState text={EMPTY.teacher.noChapters} /> : (
            <RowList
              rows={chapters.map((c, i) => ({
                id: c.id, title: c.title, description: c.description,
                onOpen: () => openChapter(c),
                onEdit: () => setDialog({ kind: 'chapter', item: c }),
                onDelete: () => removeWithConfirm(`capitolul „${c.title}"`, () => deleteChapter(c.id), reloadChapters),
                onMoveUp: i > 0 ? () => handleMoveChapter(c.id, true) : undefined,
                onMoveDown: i < chapters.length - 1 ? () => handleMoveChapter(c.id, false) : undefined,
              }))}
            />
          )
        )}

        {/* Books level */}
        {!loading && cls && !book && (
          books.length === 0 ? <EmptyState text={EMPTY.teacher.noBooks} /> : (
            <RowList
              rows={books.map((b) => ({
                id: b.id, title: b.title, description: b.description,
                onOpen: () => openBook(b),
                onEdit: () => setDialog({ kind: 'book', item: b }),
                onDelete: () => removeWithConfirm(`cartea „${b.title}"`, () => deleteBook(b.id), reloadBooks),
              }))}
            />
          )
        )}

        {/* Classes level */}
        {!loading && !cls && (
          classes.length === 0 ? <EmptyState text={EMPTY.teacher.noClasses} /> : (
            <div className="space-y-2">
              <div className="flex min-h-9 flex-wrap items-center gap-3 px-4 text-sm">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    className="size-4 accent-primary"
                    checked={classes.every((c) => selectedClasses.has(c.id))}
                    onChange={() => setSelectedClasses(classes.every((c) => selectedClasses.has(c.id)) ? new Set() : new Set(classes.map((c) => c.id)))}
                  />
                  <span>Selectează toate</span>
                </label>
                {classes.some((c) => selectedClasses.has(c.id)) && (
                  <>
                    <span className="text-muted-foreground">
                      {roCount(classes.filter((c) => selectedClasses.has(c.id)).length, 'clasă selectată', 'clase selectate')}
                    </span>
                    <Button size="sm" variant="destructive" onClick={() => void removeClasses(classes.filter((c) => selectedClasses.has(c.id)))}>
                      Șterge selectate
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setSelectedClasses(new Set())}>Deselectează</Button>
                  </>
                )}
              </div>
              {classes.map((c) => (
                <ClassCard
                  key={c.id}
                  selected={selectedClasses.has(c.id)}
                  onToggle={() => setSelectedClasses((old) => {
                    const next = new Set(old)
                    if (next.has(c.id)) next.delete(c.id)
                    else next.add(c.id)
                    return next
                  })}
                  schoolClass={c}
                  summary={summaries[c.id] ?? null}
                  teacherName={isAdmin ? teachers.find((t) => t.id === c.teacherId)?.fullName ?? null : null}
                  onOpen={() => openClass(c)}
                  onInvite={() => setDialog({ kind: 'invite', schoolClass: c })}
                  menu={[
                    { label: 'Elevii clasei', onClick: () => setDialog({ kind: 'enroll', schoolClass: c }) },
                    { label: 'Pe capitole', to: `/admin/classes/${c.id}/mastery` },
                    { label: 'Rapoarte pentru ședință', to: `/admin/classes/${c.id}/rapoarte` },
                    { label: 'Profesorii clasei', onClick: () => setDialog({ kind: 'coteachers', schoolClass: c }) },
                    { label: 'Simulări EN', onClick: () => setDialog({ kind: 'simulations', schoolClass: c }) },
                    ...(isAdmin && teachers.length > 0
                      ? [{ label: 'Schimbă profesorul', onClick: () => setDialog({ kind: 'teacher', schoolClass: c }), testId: `class-teacher-${c.id}` }]
                      : []),
                    { label: 'Editează', onClick: () => setDialog({ kind: 'class', item: c }) },
                    {
                      label: 'Șterge',
                      destructive: true,
                      onClick: () => void removeClasses([c]),
                    },
                  ]}
                />
              ))}
            </div>
          )
        )}
      </Page>

      {/* Dialogs */}
      {dialog?.kind === 'class' && (
        <TitleDescriptionDialog
          open onClose={closeDialog}
          heading={dialog.item ? 'Editează clasa' : 'Adaugă clasă'} nameLabel="Nume"
          initialName={dialog.item?.name ?? ''} initialDescription={dialog.item?.description ?? ''}
          onSubmit={async (name, desc) => { if (dialog.item) await updateClass(dialog.item.id, name, desc); else await createClass(name, desc); await reloadClasses() }}
        />
      )}
      {dialog?.kind === 'book' && cls && (
        <TitleDescriptionDialog
          open onClose={closeDialog}
          heading={dialog.item ? 'Editează cartea' : 'Adaugă carte'} nameLabel="Titlu"
          initialName={dialog.item?.title ?? ''} initialDescription={dialog.item?.description ?? ''}
          onSubmit={async (title, desc) => { if (dialog.item) await updateBook(dialog.item.id, title, desc); else await createBook(cls.id, title, desc); await reloadBooks() }}
        />
      )}
      {dialog?.kind === 'chapter' && book && (
        <TitleDescriptionDialog
          open onClose={closeDialog}
          heading={dialog.item ? 'Editează capitolul' : 'Adaugă capitol'} nameLabel="Titlu"
          initialName={dialog.item?.title ?? ''} initialDescription={dialog.item?.description ?? ''}
          onSubmit={async (title, desc) => { if (dialog.item) await updateChapter(dialog.item.id, title, desc); else await createChapter(book.id, title, desc); await reloadChapters() }}
        />
      )}
      {dialog?.kind === 'exercise' && chapter && (
        <ExerciseDialog
          open onClose={closeDialog} initial={dialog.item}
          onSubmit={async (input) => {
            if (dialog.item) {
              await updateExercise(dialog.item.id, { ...input, version: dialog.item.version })
            } else {
              await createExercise(chapter.id, input)
            }
            await reloadExercises()
          }}
        />
      )}
      {dialog?.kind === 'enroll' && (
        <EnrollDialog open onClose={closeDialog} schoolClass={dialog.schoolClass} />
      )}
      {dialog?.kind === 'invite' && (
        <ClassInviteDialog open onClose={closeDialog} schoolClass={dialog.schoolClass} />
      )}
      {dialog?.kind === 'coteachers' && <ClassTeachersDialog schoolClass={dialog.schoolClass} onClose={closeDialog} />}
      {dialog?.kind === 'simulations' && (
        <SimulationSettingsDialog classId={dialog.schoolClass.id} className={dialog.schoolClass.name} onClose={closeDialog} />
      )}
      {dialog?.kind === 'teacher' && (
        <TeacherDialog
          schoolClass={dialog.schoolClass}
          teachers={teachers}
          onClose={closeDialog}
          onSave={async (teacherId) => {
            await changeTeacher(dialog.schoolClass, teacherId)
            closeDialog()
          }}
        />
      )}
      {dialog?.kind === 'chapterQuiz' && chapter && (
        <ChapterQuizDialog
          open onClose={closeDialog} chapter={chapter} exercises={exercises}
          onCreated={(quiz) => navigate(`/admin/quizzes/${quiz.id}`)}
        />
      )}
    </>
  )
}

interface AdminRow {
  id: number
  title: string
  description: string | null
  onOpen: () => void
  onEdit: () => void
  onDelete: () => void
  onMoveUp?: () => void
  onMoveDown?: () => void
}

function RowList({ rows }: { rows: AdminRow[] }) {
  return (
    <div className="space-y-2">
      {rows.map((row) => (
        <Card key={row.id} data-testid="content-row">
          <CardContent className="flex items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="truncate font-medium">{row.title}</p>
              {row.description && <p className="truncate text-sm text-muted-foreground">{row.description}</p>}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Button size="sm" variant="outline" onClick={row.onOpen}>Deschide</Button>
              <RowMenu
                label={`Mai multe acțiuni pentru ${row.title}`}
                items={[
                  ...(row.onMoveUp ? [{ label: 'Mută mai sus', onClick: row.onMoveUp }] : []),
                  ...(row.onMoveDown ? [{ label: 'Mută mai jos', onClick: row.onMoveDown }] : []),
                  { label: 'Editează', onClick: row.onEdit },
                  { label: 'Șterge', destructive: true, onClick: row.onDelete },
                ]}
              />
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}

function ClassCard({ schoolClass, summary, teacherName, onOpen, onInvite, menu, selected, onToggle }: {
  schoolClass: SchoolClass
  selected: boolean
  onToggle: () => void
  summary: ClassSummary | null
  teacherName: string | null
  onOpen: () => void
  onInvite: () => void
  menu: RowMenuItem[]
}) {
  return (
    <Card data-testid="class-card" className="hover-lift">
      <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
        <div className="flex min-w-0 items-start gap-3">
        <input
          type="checkbox"
          aria-label={`Selectează ${schoolClass.name}`}
          className="mt-1 size-4 shrink-0 accent-primary"
          checked={selected}
          onChange={onToggle}
        />
        <div className="min-w-0">
          <p className="truncate font-medium">{schoolClass.name}</p>
          {schoolClass.description && <p className="truncate text-sm text-muted-foreground">{schoolClass.description}</p>}
          {(summary || teacherName) && (
            <p data-testid="class-summary" className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-sm text-muted-foreground">
              {summary && (
                <>
                  <span>{roCount(summary.students, 'elev', 'elevi')}</span>
                  <span>{roCount(summary.quizzes, 'test', 'teste')}</span>
                  {summary.average === null ? (
                    <span>fără note încă</span>
                  ) : (
                    <span>
                      media{' '}
                      <span className={cn('font-semibold tabular-nums', GRADE_TEXT[gradeBand(summary.average)])}>
                        {formatGrade(summary.average)}
                      </span>
                    </span>
                  )}
                </>
              )}
              {teacherName && <span>Profesor: {teacherName}</span>}
            </p>
          )}
        </div>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={onInvite}>Invită elevi</Button>
          <Button size="sm" onClick={onOpen}>Deschide</Button>
          <RowMenu label={`Mai multe acțiuni pentru ${schoolClass.name}`} items={menu} />
        </div>
      </CardContent>
    </Card>
  )
}

function TeacherDialog({ schoolClass, teachers, onClose, onSave }: {
  schoolClass: SchoolClass
  teachers: AdminUserSummary[]
  onClose: () => void
  onSave: (teacherId: number) => Promise<void>
}) {
  const [teacherId, setTeacherId] = useState<string>(schoolClass.teacherId === null ? '' : String(schoolClass.teacherId))
  const [busy, setBusy] = useState(false)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (teacherId === '') return
    setBusy(true)
    try {
      await onSave(Number(teacherId))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={`Profesorul clasei ${schoolClass.name}`}>
      <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
        <div className="flex flex-col gap-2">
          <Label htmlFor="class-teacher">Profesor</Label>
          <select
            id="class-teacher"
            data-testid="class-teacher-select"
            className={selectClass}
            value={teacherId}
            onChange={(e) => setTeacherId(e.target.value)}
          >
            {schoolClass.teacherId === null && <option value="">Fără profesor</option>}
            {teachers.map((t) => (
              <option key={t.id} value={t.id}>{t.fullName}</option>
            ))}
          </select>
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>Anulează</Button>
          <Button type="submit" disabled={busy || teacherId === '' || Number(teacherId) === schoolClass.teacherId}>
            Salvează
          </Button>
        </div>
      </form>
    </Dialog>
  )
}