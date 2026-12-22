import { Page } from '@/components/Page'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { ErrorState } from '@/components/ErrorState'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { MathContent } from '@/components/MathContent'
import { useAuth } from '@/context/AuthContext'
import { type Book, type Chapter, type Difficulty, type Exercise, type SchoolClass } from '@/lib/api'
import { useBooks, useClasses, useContentChapters, useExercises, useMyClasses } from '@/lib/queries'
import { PageHeader } from '@/components/PageHeader'
import { LoadingCards } from '@/components/LoadingCards'

const DIFFICULTY_STYLE: Record<Difficulty, { label: string; className: string }> = {
  EASY: { label: 'Ușor', className: 'bg-success/15 text-success-foreground' },
  MEDIUM: { label: 'Mediu', className: 'bg-warning/15 text-warning-foreground' },
  HARD: { label: 'Dificil', className: 'bg-destructive/15 text-destructive' },
}

function DifficultyBadge({ difficulty }: { difficulty: Difficulty }) {
  const { label, className } = DIFFICULTY_STYLE[difficulty]
  return (
    <span className={`rounded-md px-2 py-0.5 text-xs font-medium ${className}`}>{label}</span>
  )
}

function ExerciseCard({ exercise, index }: { exercise: Exercise; index: number }) {
  const [showSolution, setShowSolution] = useState(false)
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-base">Exercițiul {index}</CardTitle>
          {exercise.difficulty && <DifficultyBadge difficulty={exercise.difficulty} />}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <MathContent className="text-sm leading-relaxed">{exercise.statement}</MathContent>
        {exercise.solution && (
          <div>
            <Button variant="ghost" size="sm" onClick={() => setShowSolution((s) => !s)}>
              {showSolution ? 'Ascunde soluția' : 'Vezi soluția'}
            </Button>
            {showSolution && (
              <div className="mt-2 rounded-lg border border-border bg-muted/40 p-3">
                <MathContent className="text-sm leading-relaxed">{exercise.solution}</MathContent>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

export function ContentBrowserPage() {
  const { user } = useAuth()
  const isStudent = user?.role === 'STUDENT'
  const isParent = user?.role === 'PARENT'
  const [searchParams] = useSearchParams()
  /**
   * What is open, by id; each level's list comes from the cache. A result links straight to a chapter's exercises
   * (read once: the links inside the page do not touch the address); a level this reader cannot see is not opened.
   */
  const [open, setOpen] = useState<{ classId: number | null; bookId: number | null; chapterId: number | null }>(() => {
    const id = (name: string) => Number(searchParams.get(name)) || null
    const chapterId = id('chapter')
    return chapterId ? { classId: id('class'), bookId: id('book'), chapterId } : { classId: null, bookId: null, chapterId: null }
  })

  // Students see their own classes, parents their children's (the server filters /classes by role); admins see all.
  const myClasses = useMyClasses(isStudent)
  const allClasses = useClasses(!isStudent)
  const classesQuery = isStudent ? myClasses : allClasses
  const classes: SchoolClass[] = classesQuery.data ?? []
  const cls = classes.find((c) => c.id === open.classId) ?? null
  const booksQuery = useBooks(cls?.id ?? null)
  const books: Book[] = booksQuery.data ?? []
  const book = cls ? books.find((b) => b.id === open.bookId) ?? null : null
  const chaptersQuery = useContentChapters(book?.id ?? null)
  const chapters: Chapter[] = chaptersQuery.data ?? []
  const chapter = book ? chapters.find((c) => c.id === open.chapterId) ?? null : null
  const exercisesQuery = useExercises(chapter?.id ?? null)
  const exercises: Exercise[] = exercisesQuery.data ?? []

  // the open levels, top down: the page waits for the deepest one still on its way
  const levels = [classesQuery, ...(cls ? [booksQuery] : []), ...(book ? [chaptersQuery] : []), ...(chapter ? [exercisesQuery] : [])]
  const loading = levels.some((q) => q.isPending)
  const error = classesQuery.isError && !classesQuery.data
    ? 'Nu am putut încărca lista de clase.'
    : levels.some((q) => q.isError && !q.data) ? 'Nu am putut încărca conținutul.' : null

  const openClass = (next: SchoolClass) => setOpen({ classId: next.id, bookId: null, chapterId: null })
  const openBook = (next: Book) => setOpen((o) => ({ ...o, bookId: next.id, chapterId: null }))
  const openChapter = (next: Chapter) => setOpen((o) => ({ ...o, chapterId: next.id }))
  const goRoot = () => setOpen({ classId: null, bookId: null, chapterId: null })
  const goClass = () => setOpen((o) => ({ ...o, bookId: null, chapterId: null }))
  const goBook = () => setOpen((o) => ({ ...o, chapterId: null }))

  return (
    <Page width="work">
      <PageHeader
        title={chapter?.title ?? book?.title ?? cls?.name ?? 'Conținut'}
        description={chapter ? 'Exercițiile capitolului.' : book ? 'Capitolele cărții.' : cls ? 'Cărțile clasei.' : 'Clasele tale.'}
        breadcrumbs={cls ? [
          ...(user?.role === 'STUDENT' ? [{ label: 'Exersez', to: '/exersez' }] : []),
          { label: 'Clase', onClick: goRoot },
          { label: cls.name, onClick: goClass },
          ...(book ? [{ label: book.title, onClick: goBook }] : []),
          ...(chapter ? [{ label: chapter.title }] : []),
        ] : user?.role === 'STUDENT' ? [{ label: 'Exersez', to: '/exersez' }, { label: 'Conținut' }] : undefined}
      />

      {loading && <LoadingCards />}
      {!loading && error && <ErrorState message={error} />}

      {/* Level: exercises (a chapter is open) */}
      {!loading && !error && chapter && (
        exercises.length === 0 ? (
          <p className="text-muted-foreground">Acest capitol nu are încă exerciții.</p>
        ) : (
          <div className="space-y-3">
            {exercises.map((ex, i) => (
              <ExerciseCard key={ex.id} exercise={ex} index={i + 1} />
            ))}
          </div>
        )
      )}

      {/* Level: chapters (a book is open) */}
      {!loading && !error && book && !chapter && (
        <ItemList
          empty="Această carte nu are încă capitole."
          items={chapters.map((c) => ({ id: c.id, title: c.title, description: c.description, onOpen: () => openChapter(c) }))}
        />
      )}

      {/* Level: books (a class is open) */}
      {!loading && !error && cls && !book && (
        <ItemList
          empty="Această clasă nu are încă cărți."
          items={books.map((b) => ({ id: b.id, title: b.title, description: b.description, onOpen: () => openBook(b) }))}
        />
      )}

      {/* Level: classes (root) */}
      {!loading && !error && !cls && (
        <ItemList
          empty={
            isStudent
              ? 'Nu ești înscris în nicio clasă încă. Cere profesorului să te adauge.'
              : isParent
                ? 'Copiii tăi nu sunt înscriși în nicio clasă încă (sau nu ai niciun elev legat).'
                : 'Nu există încă nicio clasă.'
          }
          items={classes.map((c) => ({ id: c.id, title: c.name, description: c.description, onOpen: () => openClass(c) }))}
        />
      )}
    </Page>
  )
}

interface Row {
  id: number
  title: string
  description: string | null
  onOpen: () => void
}

function ItemList({ items, empty }: { items: Row[]; empty: string }) {
  if (items.length === 0) {
    return <p className="text-muted-foreground">{empty}</p>
  }
  return (
    <div className="space-y-2">
      {items.map((row) => (
        <Card key={row.id}>
          <CardHeader>
            <CardTitle className="text-base">{row.title}</CardTitle>
            {row.description && <CardDescription>{row.description}</CardDescription>}
          </CardHeader>
          <CardContent>
            <Button variant="outline" size="sm" onClick={row.onOpen}>
              Deschide
            </Button>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}
