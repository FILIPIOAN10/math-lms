import { Page } from '@/components/Page'
import { useState } from 'react'
import { LoadFailed } from '@/components/LoadFailed'
import { EmptyState } from '@/components/EmptyState'
import { EMPTY } from '@/lib/emptyStates'
import { ErrorState } from '@/components/ErrorState'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ClassTabs } from '@/components/ClassTabs'
import { Button, buttonVariants } from '@/components/ui/button'
import { useAuth } from '@/context/AuthContext'
import {
  archiveClass,
  assignClassTeacher,
  deleteBook,
  deleteChapter,
  deleteExercise,
  moveChapter,
  restoreClass,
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
import { ClassArchive } from '@/components/content/ClassArchive'
import { ClassCard } from '@/components/content/ClassCard'
import { ContentPageDialogs, type ContentDialog } from '@/components/content/ContentPageDialogs'
import { ContentRows } from '@/components/content/ContentRows'
import { ExerciseList } from '@/components/content/ExerciseList'
import { useRemoveClasses } from '@/components/content/useRemoveClasses'
import { SelectionBar } from '@/components/SelectionBar'
import { useSelection } from '@/lib/useSelection'
import { undoToast } from '@/lib/undo'
import { toast } from '@/lib/toast'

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
  const selection = useSelection()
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
  const [dialog, setDialog] = useState<ContentDialog | null>(null)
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
  const removeClasses = useRemoveClasses({
    confirm,
    onError: setError,
    onDone: () => {
      selection.clear()
      return reloadClasses()
    },
  })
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

  async function handleMoveChapter(chapterId: number, up: boolean) {
    setError(null)
    try {
      await moveChapter(chapterId, up)
      await reloadChapters()
    } catch (e) {
      setError(errorMessage(e))
    }
  }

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
        {!loading && chapter && (
          <ExerciseList
            exercises={exercises}
            onCreateTest={() => setDialog({ kind: 'chapterQuiz' })}
            onEdit={(ex) => setDialog({ kind: 'exercise', item: ex })}
            onDelete={(ex) => void removeWithConfirm('acest exercițiu', () => deleteExercise(ex.id), reloadExercises)}
          />
        )}

        {/* Chapters level */}
        {!loading && book && !chapter && (
          chapters.length === 0 ? <EmptyState text={EMPTY.teacher.noChapters} /> : (
            <ContentRows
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
            <ContentRows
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
              <SelectionBar
                visible={classes.map((c) => c.id)}
                selection={selection}
                counted={(n) => roCount(n, 'clasă selectată', 'clase selectate')}
                onDelete={() => void removeClasses(classes.filter((c) => selection.has(c.id) && !c.demo))}
              />
              {classes.map((c) => (
                <ClassCard
                  key={c.id}
                  selected={selection.has(c.id)}
                  onToggle={() => selection.toggle(c.id)}
                  schoolClass={c}
                  summary={summaries[c.id] ?? null}
                  teacherName={teacherOf(c)}
                  onOpen={() => navigate(`/admin/classes/${c.id}`)}
                  onInvite={() => setDialog({ kind: 'invite', schoolClass: c })}
                  menu={c.demo ? [
                    // It goes whole, with its made-up students: the button is on its page.
                    { label: 'Deschide', onClick: () => navigate(`/admin/classes/${c.id}`) },
                  ] : [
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
              {classes.some((c) => !c.demo && managesClass(summaries[c.id])) && (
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

      <ContentPageDialogs
        dialog={dialog}
        onClose={() => setDialog(null)}
        opened={{ cls, book, chapter }}
        exercises={exercises}
        classes={classes}
        summaries={summaries}
        teachers={teachers}
        onChangeTeacher={changeTeacher}
        reload={{ classes: reloadClasses, books: reloadBooks, chapters: reloadChapters, exercises: reloadExercises }}
      />
    </>
  )
}
