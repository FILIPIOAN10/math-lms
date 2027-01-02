import { useEffect, useLayoutEffect, useRef, useState, type ComponentProps } from 'react'
import { ArrowLeft, ArrowRight, Check } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { EmptyState } from '@/components/EmptyState'
import { ErrorState } from '@/components/ErrorState'
import { LoadFailed } from '@/components/LoadFailed'
import { LoadingCards } from '@/components/LoadingCards'
import { Page } from '@/components/Page'
import { PageHeader } from '@/components/PageHeader'
import { ZoomableImage } from '@/components/QuestionImage'
import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { ApiError, decideLessonDrawing, enChapterDrawingUrl, enChapterPhotoUrl, type ChapterDrawings } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { roCount } from '@/lib/format'
import {
  bookPageOf, chapterToOpen, drawingPlace, drawingState, leftIn, nextAfterDecision, nextChapterWithDrawings, reviewKey,
  reviewProgress,
} from '@/lib/lessonDrawings'
import { useLessonDrawings, useRefresh } from '@/lib/queries'
import { useAppQueryClient } from '@/lib/queryClient'
import { queryKeys } from '@/lib/queryKeys'
import { cn } from '@/lib/utils'

/** How long a drawing is on screen before an answer counts: at least as long as a double click takes. */
const LOOK_MS = 500

/**
 * „Desene de aprobat”: the lessons' drawings next to their page of the book, one at a time, "E bun" or "Nu" (V126). The
 * automatic check lets through only what it is sure of; the rest wait here for the teacher's eye, and no student sees
 * one before. An answer counts at once, so there is nothing to publish afterwards.
 */
export function AdminLessonDrawingsPage() {
  const drawings = useLessonDrawings()
  const chapters = drawings.data ?? null
  const [params, setParams] = useSearchParams()
  const wanted = Number(params.get('capitol')) || null
  const chapter = chapters ? chapterToOpen(chapters, wanted) : null
  const [showAll, setShowAll] = useState(false)

  // The chapter goes into the address: once its last drawing is decided, "the first with drawings left" is another one.
  useEffect(() => {
    if (chapter && chapter.chapterId !== wanted) setParams({ capitol: String(chapter.chapterId) }, { replace: true })
  }, [chapter, wanted, setParams])

  return (
    <Page width="wide">
      <PageHeader
        title="Desene de aprobat"
        description="Compară desenul făcut de aplicație cu figura din carte. Elevii văd doar desenele aprobate; la celelalte li se spune la ce pagină din carte e figura."
        breadcrumbs={[
          { label: 'Clase', to: '/admin/content' }, { label: 'Capitole EN', to: '/admin/en-chapters' }, { label: 'Desene de aprobat' },
        ]}
      />
      {drawings.isError && !chapters && <ErrorState message={errorMessage(drawings.error)} error={drawings.error} />}
      {drawings.isPending && <LoadingCards />}
      {chapters?.length === 0 && (
        <EmptyState title="Niciun desen încă" body="Desenele apar aici după ce lecțiile capitolelor sunt încărcate pe server." />
      )}
      {chapters && chapter && (
        <>
          <ChapterStrip chapters={chapters} current={chapter} />
          <ChapterReview key={chapter.chapterId} chapter={chapter} chapters={chapters} showAll={showAll} onShowAll={setShowAll} />
        </>
      )}
    </Page>
  )
}

/** How much is left over all, then every chapter with its own number left; the open one is marked. */
function ChapterStrip({ chapters, current }: { chapters: ChapterDrawings[]; current: ChapterDrawings }) {
  const { done, left, total } = reviewProgress(chapters)
  const here = useRef<HTMLAnchorElement>(null)
  // On a phone the strip scrolls sideways: the open chapter stays in view.
  useEffect(() => {
    here.current?.scrollIntoView?.({ block: 'nearest', inline: 'center' })
  }, [current.chapterId])

  return (
    <Card>
      <CardContent className="space-y-3">
        <p className="text-sm font-medium">
          {left === 0 ? 'Nu a mai rămas niciun desen' : left === 1 ? 'A rămas un desen' : `Au rămas ${roCount(left, 'desen', 'desene')}`}
        </p>
        <Progress value={done} max={total} label="Desene hotărâte de tine" valueText={`${done} din ${total}`}
                  tone={left === 0 ? 'success' : 'primary'} />
        <nav aria-label="Capitole" className="-mx-1 flex gap-1.5 overflow-x-auto p-1 sm:flex-wrap">
          {chapters.map((c) => {
            const waiting = leftIn(c)
            const open = c.chapterId === current.chapterId
            return (
              <Link
                key={c.chapterId}
                ref={open ? here : undefined}
                to={`?capitol=${c.chapterId}`}
                title={c.title}
                aria-label={`${c.code} ${c.title}: ${waiting === 0 ? 'gata' : roCount(waiting, 'desen rămas', 'desene rămase')}`}
                aria-current={open ? 'true' : undefined}
                className={cn(
                  'flex h-11 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-sm outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 sm:h-8 touch:h-11',
                  open && 'border-primary bg-primary/10 font-medium text-primary hover:bg-primary/10',
                  waiting === 0 && !open && 'text-muted-foreground',
                )}
              >
                {c.code}
                {waiting === 0
                  ? <Check aria-hidden="true" className="size-3.5 text-success" />
                  : <span className="rounded bg-muted px-1.5 text-xs text-foreground tabular-nums">{waiting}</span>}
              </Link>
            )
          })}
        </nav>
      </CardContent>
    </Card>
  )
}

/** One chapter's drawings, one after another. Mounted anew for each chapter, so nothing said about one stays on the next. */
function ChapterReview({ chapter, chapters, showAll, onShowAll }: {
  chapter: ChapterDrawings
  chapters: ChapterDrawings[]
  showAll: boolean
  onShowAll: (showAll: boolean) => void
}) {
  const client = useAppQueryClient()
  const refresh = useRefresh()
  // The drawing gone to; null = the first one left, 'end' = past the last one.
  const [at, setAt] = useState<number | 'end' | null>(null)
  // Decided on this visit: still in the row, so ← goes back to change an answer.
  const [answered, setAnswered] = useState<ReadonlySet<number>>(new Set())
  const [loaded, setLoaded] = useState<ReadonlySet<string>>(new Set())
  // The last drawing that was on screen, with its book page, for a moment.
  const [seen, setSeen] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [said, setSaid] = useState('')
  const [problem, setProblem] = useState<string | null>(null)

  const row = chapter.drawings.filter((d) => showAll || d.status === 'PENDING' || answered.has(d.id))
  const current = at === 'end' ? undefined
    : row.find((d) => d.id === at) ?? row.find((d) => d.status === 'PENDING') ?? (showAll ? row[0] : undefined)
  const index = current ? row.indexOf(current) : row.length
  const previous = row[index - 1]
  const next = row[index + 1]
  const nothingLeft = leftIn(chapter) === 0
  const state = current ? drawingState(current) : null

  const pageUrl = current && enChapterPhotoUrl(chapter.chapterId, current.photoId)
  const drawingUrl = current && enChapterDrawingUrl(chapter.chapterId, current.id)
  // No answer about something not seen: both pictures have to be on screen first, and for a moment, or the second half
  // of a double click would answer about the next drawing.
  const onScreen = pageUrl !== undefined && drawingUrl !== undefined && loaded.has(pageUrl) && loaded.has(drawingUrl)
  useEffect(() => {
    if (!onScreen) return
    const timer = setTimeout(() => setSeen(drawingUrl), LOOK_MS)
    return () => clearTimeout(timer)
  }, [onScreen, drawingUrl])
  const ready = !saving && onScreen && seen === drawingUrl

  // The next pair comes while this one is being looked at.
  const nextPageUrl = next && enChapterPhotoUrl(chapter.chapterId, next.photoId)
  const nextDrawingUrl = next && enChapterDrawingUrl(chapter.chapterId, next.id)
  useEffect(() => {
    if (!onScreen) return
    for (const url of [nextPageUrl, nextDrawingUrl]) if (url) new Image().src = url
  }, [onScreen, nextPageUrl, nextDrawingUrl])

  function go(to: number | 'end') {
    if (saving) return
    setProblem(null)
    setAt(to)
  }
  const goBack = previous && (() => go(previous.id))
  const goOn = next ? () => go(next.id) : current && nothingLeft ? () => go('end') : undefined

  async function answer(approved: boolean) {
    if (!current || !ready) return
    setSaving(true)
    setProblem(null)
    try {
      const decided = await decideLessonDrawing(chapter.chapterId, current.id, approved)
      client.setQueryData<ChapterDrawings[]>(queryKeys.chapters.drawings(), (list) => list?.map((c) =>
        c.chapterId === chapter.chapterId ? { ...c, drawings: c.drawings.map((d) => (d.id === decided.id ? decided : d)) } : c))
      setAnswered((ids) => new Set(ids).add(decided.id))
      setAt(nextAfterDecision(row, decided.id, showAll) ?? 'end')
      setSaid(`${approved ? 'Aprobat' : 'Respins'}: ${decided.description}`)
      void refresh(queryKeys.chapters.enLesson(chapter.chapterId))
    } catch (e) {
      setSaid('')
      if (e instanceof ApiError && e.status === 404) {
        setProblem('Desenul a fost înlocuit între timp. Uită-te la cel nou.')
        void refresh(queryKeys.chapters.drawings())
      } else {
        setProblem(errorMessage(e))
      }
    } finally {
      setSaving(false)
    }
  }

  // Without a dependency list, and in step with the screen (a layout effect), on purpose: a key always answers for the
  // drawing now shown.
  useLayoutEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const key = reviewKey(e, document.querySelector('[role="dialog"], [role="menu"]') !== null)
      if (!key) return
      e.preventDefault()
      if (key === 'approve') void answer(true)
      else if (key === 'reject') void answer(false)
      else if (key === 'previous') goBack?.()
      else goOn?.()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  // On a phone the book page is under the drawing: each next drawing comes into view. The last answer takes the buttons
  // away, so the way on takes the focus, for whoever works without a mouse.
  const card = useRef<HTMLDivElement>(null)
  const onward = useRef<HTMLAnchorElement>(null)
  useEffect(() => {
    if (at === 'end') onward.current?.focus()
    else if (at !== null) card.current?.scrollIntoView?.({ block: 'nearest' })
  }, [at])

  const pictureLoaded = (url: string) => setLoaded((urls) => new Set(urls).add(url))
  const nextChapter = nextChapterWithDrawings(chapters, chapter.chapterId)

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h2 className="text-lg font-semibold">{chapter.code} {chapter.title}</h2>
          {current && <p className="text-sm text-muted-foreground tabular-nums">Desenul {index + 1} din {row.length}</p>}
        </div>
        <label className="flex min-h-11 items-center gap-2 text-sm sm:min-h-0 touch:min-h-11">
          <input
            type="checkbox"
            className="size-4 accent-primary"
            checked={showAll}
            onChange={(e) => {
              onShowAll(e.target.checked)
              if (at === 'end') setAt(null)
            }}
          />
          Arată și desenele hotărâte
        </label>
      </div>

      {current && pageUrl && drawingUrl ? (
        <div className="flex flex-col gap-4 lg:grid lg:grid-cols-2 lg:items-start xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          {/* On a phone: the drawing, the page under it, and the answers always at hand at the bottom of the screen. */}
          <div className="contents lg:sticky lg:top-4 lg:block lg:space-y-4">
            <div className="sticky bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-10 order-last rounded-xl border bg-card p-2 shadow-lg md:bottom-4 lg:static lg:shadow-none">
              <div className="flex gap-2">
                <Button variant="ghost" size="icon-lg" aria-label="Desenul dinainte" aria-keyshortcuts="ArrowLeft"
                        disabled={!goBack} onClick={goBack}>
                  <ArrowLeft aria-hidden="true" />
                </Button>
                <AnswerButton shortcut="B" ready={ready} onClick={() => void answer(true)}>E bun</AnswerButton>
                <AnswerButton shortcut="N" ready={ready} variant="outline" onClick={() => void answer(false)}>Nu</AnswerButton>
                <Button variant="ghost" size="icon-lg" aria-label="Desenul următor" aria-keyshortcuts="ArrowRight"
                        disabled={!goOn} onClick={goOn}>
                  <ArrowRight aria-hidden="true" />
                </Button>
              </div>
              {problem && <p role="alert" className="px-1 pt-1.5 text-sm text-destructive">{problem}</p>}
              <p role="status" className="truncate px-1 pt-1.5 text-sm text-muted-foreground">{said || 'Arată ca figura din carte?'}</p>
            </div>
            <Card ref={card} className="scroll-mt-18 scroll-mb-44 lg:scroll-my-4">
              <CardContent className="space-y-3">
                <Picture key={drawingUrl} src={drawingUrl} alt={current.description} what="Desenul" testId="lesson-drawing"
                         boxClassName="min-h-40" imgClassName="max-h-96" onLoaded={() => pictureLoaded(drawingUrl)} />
                <div className="space-y-1">
                  <p className="font-medium text-pretty">{current.description}</p>
                  <p className="text-sm text-muted-foreground">{drawingPlace(current)}</p>
                </div>
                {state && (
                  <p className="flex flex-wrap items-center gap-2 text-sm">
                    <Badge variant={state.tone}>{state.label}</Badge>
                    <span className="text-muted-foreground">{state.detail}</span>
                  </p>
                )}
              </CardContent>
            </Card>
          </div>
          <Picture key={pageUrl} src={pageUrl} alt={bookPageOf(current)} what="Pagina din carte" testId="book-page"
                   boxClassName="min-h-96" imgClassName="max-h-[90dvh]" onLoaded={() => pictureLoaded(pageUrl)} />
        </div>
      ) : (
        <EmptyState
          symbol="✓"
          title={nextChapter ? `Gata cu ${chapter.code}` : 'Ai hotărât toate desenele'}
          body={decidedText(nextChapter ? [chapter] : chapters)}
          action={nextChapter ? (
            <Link ref={onward} to={`?capitol=${nextChapter.chapterId}`} className={buttonVariants()}>
              Mai departe: {nextChapter.code} {nextChapter.title} ({roCount(leftIn(nextChapter), 'desen', 'desene')})
            </Link>
          ) : (
            <Link ref={onward} to="/admin/en-chapters" className={buttonVariants({ variant: 'outline' })}>Înapoi la capitole</Link>
          )}
        />
      )}
    </section>
  )
}

/** "3 desene aprobate, 1 desen respins." */
function decidedText(chapters: ChapterDrawings[]): string {
  const count = (status: string) => chapters.reduce((n, c) => n + c.drawings.filter((d) => d.status === status).length, 0)
  const rejected = count('REJECTED')
  return roCount(count('APPROVED'), 'desen aprobat', 'desene aprobate')
    + (rejected > 0 ? `, ${roCount(rejected, 'desen respins', 'desene respinse')}.` : '.')
}

/**
 * One of the two answers, with its key written on it. Not ready, it only says so (aria-disabled): a really disabled
 * button would drop the keyboard's focus at every answer.
 */
function AnswerButton({ shortcut, ready, children, ...props }: { shortcut: string; ready: boolean } & ComponentProps<typeof Button>) {
  return (
    <Button
      size="lg"
      className="flex-1 aria-disabled:opacity-50"
      aria-disabled={!ready || undefined}
      aria-keyshortcuts={shortcut}
      // Held down, Enter presses the button again and again: on drawings nobody has looked at yet.
      onKeyDown={(e) => {
        if (e.key === 'Enter' && e.repeat) e.preventDefault()
      }}
      {...props}
    >
      {children}
      <kbd aria-hidden="true" className="hidden rounded border border-current/40 px-1.5 font-mono text-xs lg:inline">{shortcut}</kbd>
    </Button>
  )
}

/** One of the two pictures compared: a click enlarges it, `onLoaded` says it is on screen, a failed one can be tried again. */
function Picture({ src, alt, what, testId, boxClassName, imgClassName, onLoaded }: {
  src: string
  alt: string
  /** What to call it when it does not load. */
  what: string
  testId: string
  boxClassName: string
  imgClassName: string
  onLoaded: () => void
}) {
  const [failed, setFailed] = useState(false)
  return (
    // The box keeps its place while the next picture loads, so the page does not jump at every answer.
    <div className={cn('flex items-center justify-center', boxClassName)}>
      {failed
        ? <LoadFailed message={`${what} nu s-a încărcat.`} onRetry={() => setFailed(false)} />
        : <ZoomableImage src={src} alt={alt} testId={testId} imgClassName={imgClassName} onLoad={onLoaded} onError={() => setFailed(true)} />}
    </div>
  )
}
