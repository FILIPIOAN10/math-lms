import { Page } from '@/components/Page'
import { useState } from 'react'
import { LoadFailed } from '@/components/LoadFailed'
import { EmptyState } from '@/components/EmptyState'
import { EMPTY } from '@/lib/emptyStates'
import { MathContent } from '@/components/MathContent'
import { ErrorState } from '@/components/ErrorState'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ChapterQuizDialog } from '@/components/ChapterQuizDialog'
import { ClassTabs } from '@/components/ClassTabs'
import { ClassInviteDialog } from '@/components/ClassInviteDialog'
import { RowMenu, type RowMenuItem } from '@/components/RowMenu'
import { ClassTeachersDialog } from '@/components/ClassTeachersDialog'
import { SimulationSettingsDialog } from '@/components/SimulationSettingsDialog'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useAuth } from '@/context/AuthContext'
import {
  archiveClass,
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
  moveChapter,
  restoreClass,
  updateBook,
  updateChapter,
  updateClass,
  updateExercise,
  type AdminUserSummary,
  type Book,
  type Chapter,
  type ClassSummary,
  type Exercise,
  type SchoolClass,
} from '@/lib/api'
import { useActiveUsers, useArchivedClasses, useBooks, useClassSummaries, useClasses, useContentChapters, useExercises, useRefresh } from '@/lib/queries'
import { queryKeys } from '@/lib/queryKeys'
import { PageHeader } from '@/components/PageHeader'
import { useConfirm } from '@/components/useConfirm'
import { errorMessage } from '@/lib/errors'
import { roCount } from '@/lib/format'
import { managesClass } from '@/lib/school'
import { LoadingCards } from '@/components/LoadingCards'
import { TitleDescriptionDialog, ExerciseDialog, TeacherDialog } from '@/components/content/ContentDialogs'
import { ClassArchive, ClassNumbers } from '@/components/content/ClassArchive'
import { SchoolYearDialog } from '@/components/content/SchoolYearDialog'
import { undoToast } from '@/lib/undo'
import { toast } from '@/lib/toast'

type Dialogs =
  | { kind: 'class'; item: SchoolClass | null }
  | { kind: 'book'; item: Book | null }
  | { kind: 'chapter'; item: Chapter | null }
  | { kind: 'exercise'; item: Exercise | null }
  | { kind: 'invite'; schoolClass: SchoolClass }
  | { kind: 'teacher'; schoolClass: SchoolClass }
  | { kind: 'coteachers'; schoolClass: SchoolClass }
  | { kind: 'simulations'; schoolClass: SchoolClass }
  | { kind: 'chapterQuiz' }
  | { kind: 'schoolYear' }
  | null

/**
 * Clase: every class of this year, each opening its own page, and the archive under them. With a class in the address
 * (`/admin/classes/:classId/carti`) it is that class's "Cărți" tab: its books, then their chapters and exercises.
 */
export function AdminContentPage() {
  const { classId } = useParams()
  const { user } = useAuth()
  const isAdmin = user?.role === 'ADMIN'
  // The classes, their numbers and the teachers come from the query cache (lib/queries).
  const refresh = useRefresh()
  const classesQuery = useClasses()
  const classes = classesQuery.data ?? []
  const archivedQuery = useArchivedClasses(classId === undefined)
  const archived = archivedQuery.data ?? []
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
  const cls = classId === undefined ? null : classes.find((c) => c.id === Number(classId)) ?? null
  const [openedBook, setBook] = useState<Book | null>(null)
  const [openedChapter, setChapter] = useState<Chapter | null>(null)
  // A book opened in one class is not open in another, nor on the list of classes.
  const book = openedBook && openedBook.schoolClassId === cls?.id ? openedBook : null
  const chapter = book ? openedChapter : null
  // the opened class's books, the opened book's chapters, the opened chapter's exercises: each level stays cached, the
  // same as on „Conținut” (a change here shows there too)
  const booksQuery = useBooks(cls?.id ?? null)
  const chaptersQuery = useContentChapters(book?.id ?? null)
  const exercisesQuery = useExercises(chapter?.id ?? null)
  const books: Book[] = booksQuery.data ?? []
  const chapters: Chapter[] = chaptersQuery.data ?? []
  const exercises: Exercise[] = exercisesQuery.data ?? []
  // the deepest level open is the one on screen
  const step = chapter ? exercisesQuery : book ? chaptersQuery : cls ? booksQuery : null
  const loading = classesQuery.isPending || (step?.isPending ?? false)
  const [error, setError] = useState<string | null>(null)
  const [dialog, setDialog] = useState<Dialogs>(null)
  const stepError = step?.error && !step.data ? errorMessage(step.error) : null
  const missing = classId !== undefined && classesQuery.data !== undefined && cls === null
  const loadError = missing ? 'Clasa nu există, nu e a ta sau e în arhivă.' : stepError ?? (classesQuery.error && !classesQuery.data ? errorMessage(classesQuery.error) : null)

  // the per-class numbers and the teacher list are extras: the classes still show, but the page says what is missing
  const summariesFailed = summariesQuery.error !== null
  const teachersFailed = isAdmin && (teacherQuery.error !== null || adminQuery.error !== null)
  const archiveFailed = archivedQuery.error !== null
  const loadSummaries = () => summariesQuery.refetch()
  const loadTeachers = () => Promise.all([teacherQuery.refetch(), adminQuery.refetch()])

  const reloadClasses = () => refresh(queryKeys.classes.all)
  const teacherOf = (c: SchoolClass) => (isAdmin ? teachers.find((t) => t.id === c.teacherId)?.fullName ?? null : null)

  async function archive(c: SchoolClass) {
    const yes = await confirm({
      title: `Muți clasa „${c.name}” în arhivă?`,
      body: (
        <span className="block space-y-2">
          <span className="block">
            Elevii și părinții nu o mai văd: nici temele, nici testele, nici anunțurile ei. Notele rămân. Clasa o găsești în
            „Arhivă”, sub listă, și o poți scoate de acolo oricând. Lângă nume apare anul școlar, ca o clasă nouă să se poată
            numi la fel.
          </span>
          <span className="block">Elevii merg mai departe cu tine? Folosește „An școlar nou”: le deschide și clasa următoare.</span>
        </span>
      ),
      confirmLabel: 'Arhivează',
    })
    if (!yes) return
    setError(null)
    try {
      await archiveClass(c.id)
      undoToast(`Clasa „${c.name}” e în arhivă.`, () => putBack(c), `archived-${c.id}`)
      await reloadClasses()
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  async function putBack(c: SchoolClass) {
    const restored = await restoreClass(c.id)
    toast({ message: `„${restored.name}” e din nou între clasele tale, iar elevii ei o văd.`, tone: 'success' })
    await reloadClasses()
  }

  async function changeTeacher(c: SchoolClass, teacherId: number) {
    setError(null)
    try {
      await assignClassTeacher(c.id, teacherId)
      await reloadClasses()
    } catch (e) {
      setError(errorMessage(e))
    }
  }
  const reloadBooks = () => (cls ? refresh(queryKeys.content.books(cls.id)) : Promise.resolve())
  const reloadChapters = () => (book ? refresh(queryKeys.content.chapters(book.id)) : Promise.resolve())
  const reloadExercises = () => (chapter ? refresh(queryKeys.content.exercises(chapter.id)) : Promise.resolve())

  // each level is its own query (keyed by the id), so a slower answer for an earlier pick never fills the lists
  function openBook(b: Book) {
    setBook(b)
    setChapter(null)
  }
  function openChapter(ch: Chapter) {
    setChapter(ch)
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
                  : 'Deschide o clasă ca să-i vezi elevii, temele, rezultatele și cărțile.'
          }
          breadcrumbs={cls ? [
            { label: 'Clase', to: '/admin/content' },
            { label: cls.name, onClick: () => { setBook(null); setChapter(null) } },
            ...(book ? [{ label: book.title, onClick: () => setChapter(null) }] : []),
            ...(chapter ? [{ label: chapter.title }] : []),
          ] : classId !== undefined ? [{ label: 'Clase', to: '/admin/content' }] : undefined}
          actions={
            <>
              {classId === undefined && isAdmin && <Link to="/admin/en-chapters" className={buttonVariants({ variant: 'outline' })}>Capitole EN</Link>}
              {classId === undefined && <Button onClick={() => setDialog({ kind: 'class', item: null })}>Adaugă clasă</Button>}
              {cls && !book && <Button onClick={() => setDialog({ kind: 'book', item: null })}>Adaugă carte</Button>}
              {book && !chapter && <Button onClick={() => setDialog({ kind: 'chapter', item: null })}>Adaugă capitol</Button>}
              {chapter && <Button onClick={() => setDialog({ kind: 'exercise', item: null })}>Adaugă exercițiu</Button>}
            </>
          }
        />

        {cls && !book && <ClassTabs classId={cls.id} current="books" />}

        {loadError && <ErrorState message={loadError} />}
        {!loadError && (summariesFailed || teachersFailed || archiveFailed) && (
          <LoadFailed
            message={summariesFailed ? 'Cifrele pe clase nu s-au încărcat.'
              : teachersFailed ? 'Lista profesorilor nu s-a încărcat.' : 'Clasele din arhivă nu s-au încărcat.'}
            onRetry={() => {
              if (summariesFailed) void loadSummaries()
              if (teachersFailed) void loadTeachers()
              if (archiveFailed) void archivedQuery.refetch()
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
        {!loading && classId === undefined && (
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
                  teacherName={teacherOf(c)}
                  onOpen={() => navigate(`/admin/classes/${c.id}`)}
                  onInvite={() => setDialog({ kind: 'invite', schoolClass: c })}
                  menu={[
                    { label: 'Profesorii clasei', onClick: () => setDialog({ kind: 'coteachers', schoolClass: c }) },
                    { label: 'Simulări EN', onClick: () => setDialog({ kind: 'simulations', schoolClass: c }) },
                    ...(isAdmin && teachers.length > 0
                      ? [{ label: 'Schimbă profesorul', onClick: () => setDialog({ kind: 'teacher', schoolClass: c }), testId: `class-teacher-${c.id}` }]
                      : []),
                    { label: 'Editează', onClick: () => setDialog({ kind: 'class', item: c }) },
                    ...(managesClass(summaries[c.id]) ? [{ label: 'Arhivează', onClick: () => void archive(c) }] : []),
                    {
                      label: 'Șterge',
                      destructive: true,
                      onClick: () => void removeClasses([c]),
                    },
                  ]}
                />
              ))}
              {classes.some((c) => managesClass(summaries[c.id])) && (
                <div className="flex flex-wrap items-center justify-end gap-3 pt-1 text-sm text-muted-foreground">
                  <span>S-a încheiat anul școlar?</span>
                  <Button size="sm" variant="outline" onClick={() => setDialog({ kind: 'schoolYear' })}>An școlar nou</Button>
                </div>
              )}
            </div>
          )
        )}
        {!loading && classId === undefined && archived.length > 0 && (
          <ClassArchive
            classes={archived}
            summaries={summaries}
            teacherOf={teacherOf}
            onOpen={(c) => navigate(`/admin/classes/${c.id}`)}
            menuOf={(c) => !managesClass(summaries[c.id]) ? [] : [
              { label: 'Scoate din arhivă', onClick: () => void putBack(c).catch((e) => setError(errorMessage(e))) },
              { label: 'Editează', onClick: () => setDialog({ kind: 'class', item: c }) },
              { label: 'Șterge', destructive: true, onClick: () => void removeClasses([c]) },
            ]}
          />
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
      {dialog?.kind === 'schoolYear' && (
        <SchoolYearDialog
          classes={classes}
          summaries={summaries}
          onClose={closeDialog}
          onStarted={async (opened, ended) => {
            toast({
              message: `Anul școlar nou a început: ${opened.length > 0 ? `${roCount(opened.length, 'clasă nouă', 'clase noi')}, ` : ''}${roCount(ended, 'clasă', 'clase')} în arhivă.`,
              tone: 'success',
            })
            await reloadClasses()
          }}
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
          <ClassNumbers summary={summary} teacherName={teacherName} />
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
