import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { ErrorState } from '@/components/ErrorState'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { MathContent } from '@/components/MathContent'
import { useAuth } from '@/context/AuthContext'
import {
  listBooks,
  listChapters,
  listClasses,
  listExercises,
  listMyClasses,
  type Book,
  type Chapter,
  type Difficulty,
  type Exercise,
  type SchoolClass,
} from '@/lib/api'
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
  const [classes, setClasses] = useState<SchoolClass[]>([])
  const [cls, setCls] = useState<SchoolClass | null>(null)
  const [books, setBooks] = useState<Book[]>([])
  const [book, setBook] = useState<Book | null>(null)
  const [chapters, setChapters] = useState<Chapter[]>([])
  const [chapter, setChapter] = useState<Chapter | null>(null)
  const [exercises, setExercises] = useState<Exercise[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [searchParams] = useSearchParams()
  const linked = {
    classId: Number(searchParams.get('class')),
    bookId: Number(searchParams.get('book')),
    chapterId: Number(searchParams.get('chapter')),
  }

  /** A result links straight to a chapter's exercises. A class, book or chapter this reader cannot see stays on the list. */
  async function openLinked(list: SchoolClass[]) {
    const linkedClass = list.find((c) => c.id === linked.classId)
    if (!linkedClass) return
    const linkedBooks = await listBooks(linkedClass.id)
    const linkedBook = linkedBooks.find((b) => b.id === linked.bookId)
    if (!linkedBook) return
    const linkedChapters = await listChapters(linkedBook.id)
    const linkedChapter = linkedChapters.find((c) => c.id === linked.chapterId)
    if (!linkedChapter) return
    const linkedExercises = await listExercises(linkedChapter.id)
    setCls(linkedClass)
    setBooks(linkedBooks)
    setBook(linkedBook)
    setChapters(linkedChapters)
    setChapter(linkedChapter)
    setExercises(linkedExercises)
  }

  useEffect(() => {
    // Students see their own classes, parents their children's (the server filters /classes by role); admins see all.
    ;(isStudent ? listMyClasses() : listClasses())
      .then(async (list) => {
        setClasses(list)
        if (linked.chapterId) await openLinked(list)
      })
      .catch(() => setError('Nu am putut încărca lista de clase.'))
      .finally(() => setLoading(false))
    // Read once: the links inside the page do not touch the address.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isStudent])

  // only the latest opened class/book/chapter may fill the lists: a slower earlier answer is dropped
  const latest = useRef(0)
  async function load<T>(promise: Promise<T>, apply: (value: T) => void) {
    const mine = ++latest.current
    setError(null)
    setLoading(true)
    try {
      const value = await promise
      if (latest.current === mine) apply(value)
    } catch {
      if (latest.current === mine) setError('Nu am putut încărca conținutul.')
    } finally {
      if (latest.current === mine) setLoading(false)
    }
  }

  function openClass(next: SchoolClass) {
    setCls(next)
    setBook(null)
    setChapter(null)
    setBooks([])
    setChapters([])
    setExercises([])
    void load(listBooks(next.id), setBooks)
  }

  function openBook(next: Book) {
    setBook(next)
    setChapter(null)
    setChapters([])
    setExercises([])
    void load(listChapters(next.id), setChapters)
  }

  function openChapter(next: Chapter) {
    setChapter(next)
    setExercises([])
    void load(listExercises(next.id), setExercises)
  }

  function goRoot() {
    setCls(null)
    setBook(null)
    setChapter(null)
  }

  function goClass() {
    setBook(null)
    setChapter(null)
  }

  function goBook() {
    setChapter(null)
  }

  return (
    <div className="p-4">
      <div className="mx-auto max-w-3xl space-y-4">
        <PageHeader
          title={chapter?.title ?? book?.title ?? cls?.name ?? 'Conținut'}
          description={chapter ? 'Exercițiile capitolului.' : book ? 'Capitolele cărții.' : cls ? 'Cărțile clasei.' : 'Clasele tale.'}
          breadcrumbs={cls ? [
            { label: 'Clase', onClick: goRoot },
            { label: cls.name, onClick: goClass },
            ...(book ? [{ label: book.title, onClick: goBook }] : []),
            ...(chapter ? [{ label: chapter.title }] : []),
          ] : undefined}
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
      </div>
    </div>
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
