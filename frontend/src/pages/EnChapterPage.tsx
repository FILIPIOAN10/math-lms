import { Page } from '@/components/Page'
import { VideoLink } from '@/components/VideoLink'
import { Suspense, useEffect, useRef, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Button, buttonVariants } from '@/components/ui/button'
import { ErrorState } from '@/components/ErrorState'
import { useAuth } from '@/context/AuthContext'
import { Card, CardContent } from '@/components/ui/card'
import { LessonChecks } from '@/components/LessonChecks'
import { LessonPages } from '@/components/LessonPages'
import { MarkdownText } from '@/components/MarkdownText'
import { MathContent } from '@/components/MathContent'
import { OfflineStrip } from '@/components/OfflineStrip'
import { PageHeader } from '@/components/PageHeader'
import { PhotoViewer } from '@/components/PhotoViewer'
import { ZoomableImage } from '@/components/QuestionImage'
import { HomeSection } from '@/components/home/HomeBits'
import { LessonRunPanel } from '@/components/LessonRunPanel'
import { WrittenLessonSection } from '@/components/WrittenLessonSection'
import {
  enChapterPhotoUrl,
  enExampleImageUrl,
  showEnChapterLesson,
  markEnLessonPageReviewed,
  markStudyPlanStep,
  type EnChapterPage as EnChapterPageDto,
  type EnLesson,
  type EnExample,
  type EnSection,
} from '@/lib/api'
import { useOfflineCopy } from '@/lib/offlineCopy'
import { useEnChapterPage, useEnChapters, useEnLesson } from '@/lib/queries'
import { useAppQueryClient } from '@/lib/queryClient'
import { queryKeys } from '@/lib/queryKeys'
import {
  backToTest,
  nextEnChapter,
  photoIndexOf,
  previousEnChapter,
  rememberLessonTab,
  returnLabel,
  returnPathOf,
  withReturn,
  withoutRepeatedTitle,
} from '@/lib/enChapters'
import { errorMessage } from '@/lib/errors'
import { roCount } from '@/lib/format'
import { figuresOf } from '@/lib/interactiveFigures'
import { markStepBeforeLeaving, PLAN_PATH } from '@/lib/studyPlan'
import { cn } from '@/lib/utils'
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { readingTextClass } from '@/lib/formClasses'
import { LoadingCards } from '@/components/LoadingCards'

/** One worked example: try it first, then open the explained solution. */
function ExampleCard({ chapterId, example, number }: { chapterId: number; example: EnExample; number: number }) {
  const [shown, setShown] = useState(false)
  return (
    <Card data-testid={`en-example-${example.id}`} className="py-0">
      <CardContent className="space-y-3 py-4">
        <p className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
          <span aria-hidden="true" className="flex size-6 items-center tabular-nums justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
            {number}
          </span>
          Modelul {number}
        </p>
        <MathContent large className={cn('whitespace-pre-wrap', readingTextClass)}>{example.statement}</MathContent>
        {example.image && (
          <ZoomableImage
            src={enExampleImageUrl(chapterId, example.id, example.image)}
            alt={`Figura modelului ${number}`}
            imgClassName="max-h-72"
          />
        )}
        <Button variant="outline" size="sm" onClick={() => setShown((s) => !s)} aria-expanded={shown}>
          <ChevronDown aria-hidden="true" className={cn('transition-transform duration-200', shown && 'rotate-180')} />
          {shown ? 'Ascunde rezolvarea' : 'Arată rezolvarea'}
        </Button>
        {shown && (
          <div className="feedback-in rounded-lg border-l-4 border-primary/40 bg-muted/60 px-3 py-2">
            <p className="text-xs font-medium text-muted-foreground">Rezolvare</p>
            <MathContent className={cn('whitespace-pre-wrap', readingTextClass)}>{example.solution}</MathContent>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

/** The previous or next chapter, as a wide link: a small grey "Capitolul următor" over the chapter's name. */
function ChapterStep({ to, direction, chapter }: {
  to: string
  direction: 'previous' | 'next'
  chapter: { code: string; title: string }
}) {
  const label = direction === 'next' ? 'Capitolul următor' : 'Capitolul anterior'
  const Icon = direction === 'next' ? ChevronRight : ChevronLeft
  return (
    <Link
      to={to}
      aria-label={`${label}: ${chapter.code} · ${chapter.title}`}
      className={cn('flex min-h-14 items-center gap-3 rounded-xl border bg-card px-4 py-2.5 shadow-xs transition-colors hover:border-primary/40 hover:bg-primary/5',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        direction === 'next' && 'sm:col-start-2 sm:flex-row-reverse sm:text-right')}
    >
      <Icon aria-hidden="true" className={cn('size-5 shrink-0 text-muted-foreground', direction === 'next' && 'order-last sm:order-none')} />
      <span className="min-w-0 flex-1">
        <span className="block text-xs text-muted-foreground">{label}</span>
        <span className="block font-medium">{chapter.code} · {chapter.title}</span>
      </span>
    </Link>
  )
}

/** A point is stored as "Section: Point"; under its section only the point's own name is shown. */
function shortTitle(section: EnSection, all: EnSection[]): string {
  const parent = all.find((s) => s.id === section.parentId)
  const prefix = parent ? `${parent.title}: ` : ''
  return prefix && section.title.startsWith(prefix) ? section.title.slice(prefix.length) : section.title
}

/** The number the book gives it: "5." for AIS5, "5.5." for AIS5P5; nothing for a code that is not a section. */
function numberOf(code: string): string {
  const match = /S(\d+)(?:P(\d+))?$/.exec(code)
  if (!match) return ''
  return match[2] ? `${match[1]}.${match[2]}.` : `${match[1]}.`
}

/** The heading of a section in the book's own style: "5.5. Ordinea efectuării operațiilor". */
function headingOf(section: EnSection, all: EnSection[]): string {
  const number = numberOf(section.code)
  return number ? `${number} ${shortTitle(section, all)}` : shortTitle(section, all)
}

/** Something of its own to read or watch under its heading. */
function hasLesson(section: EnSection): boolean {
  return Boolean(section.notes || section.videoId)
}

const SERIF = '"Times New Roman", Times, serif'

/**
 * An EN chapter as a student (or parent) reads it: the theory written out, chapter section by section, with a table
 * of contents that jumps to each one, the pages of the book as photos (to check the text against), and the worked
 * examples. A section or a point has no page of its own: its address opens its chapter, at that section.
 */
export function EnChapterPage() {
  const { id } = useParams()
  const chapterId = Number(id)
  const [search] = useSearchParams()
  const wantedSection = Number(search.get('sectiune')) || null
  // A link that names a page of the book ("Deschide lecția G5, pagina 144"): its written-out page when there is one.
  const wantedPage = Number(search.get('pagina')) || null
  const pageQuery = useEnChapterPage(chapterId)
  const page: EnChapterPageDto | null = pageQuery.data ?? null
  // Read from this device's copy: the text and the formulas, without photos and without anything that saves.
  const offlineSince = useOfflineCopy(queryKeys.chapters.enPage(chapterId), pageQuery.refetch)
  const offline = offlineSince !== null
  // An error belongs to the chapter it happened on: a refused "Arată-o elevilor" is not the next chapter's.
  const [failure, setFailure] = useState<{ chapterId: number; message: string } | null>(null)
  const setError = (message: string) => setFailure({ chapterId, message })
  const error = (failure?.chapterId === chapterId ? failure.message : null)
    ?? (pageQuery.isError && !page ? errorMessage(pageQuery.error) : null)
  const [viewing, setViewing] = useState<number | null>(null)
  const [photosShown, setPhotosShown] = useState(false)
  const [contentsShown, setContentsShown] = useState(false)
  // Only for "Capitolul anterior / următor": the page works without it.
  const chapterList = useEnChapters().data
  const next = chapterList ? nextEnChapter(chapterList, chapterId) : null
  const previous = chapterList ? previousEnChapter(chapterList, chapterId) : null
  const openedFor = useRef<number | null>(null)
  const navigate = useNavigate()
  // Arrived from inside the app (a result's "revezi capitolul", the list): "Înapoi" returns there.
  const cameFromApp = useLocation().key !== 'default'
  // Opened from a test's "Vezi lecția": the way back to it, kept through the next/previous chapters and the practice.
  const back = returnPathOf(search)
  useEffect(() => {
    if (back) rememberLessonTab(search)
  }, [back, search])
  // After the theory a student practises it (Khan's "practice this unit"); staff and parents only read the page.
  const role = useAuth().user?.role
  const student = role === 'STUDENT'
  // Opened from the plan: at the end of the lesson, going on (to the practice or back to the plan) ticks "Citește lecția".
  const fromPlan = student && back !== null && back.startsWith(PLAN_PATH)
  const [leaving, setLeaving] = useState(false)
  const teacher = role === 'ADMIN'
  // The book's pages written out with the app's drawings; a student gets them once the teacher has shown them.
  // Only for "Lecția completă": the page works without it.
  const lessonQuery = useEnLesson(chapterId)
  const lesson = lessonQuery.data ?? null
  // The lesson request has answered (or failed): until then a link to a page cannot tell where it goes.
  const lessonSettled = !lessonQuery.isPending
  const client = useAppQueryClient()
  /** A change the server has accepted, written into this chapter's cached lesson. */
  const setLesson = (change: (l: EnLesson) => EnLesson) =>
    client.setQueryData<EnLesson>(queryKeys.chapters.enLesson(chapterId), (l) => (l ? change(l) : l))
  // the written lesson is open on this chapter only: another chapter starts with it closed
  const [lessonOpenFor, setLessonOpenFor] = useState<number | null>(null)
  const lessonOpen = lessonOpenFor === chapterId
  const [showing, setShowing] = useState(false)
  const [linkedPage, setLinkedPage] = useState<number | null>(null)
  const pageOpenedFor = useRef<number | null>(null)

  /**
   * The section's written text when it (or a point under it) has one: the table of contents folds away first, so the
   * text is right below instead of a screen of entries further down. Otherwise the photo of the page where it starts.
   */
  function openSection(section: EnSection) {
    if (!page) return
    if (hasLesson(section) || page.sections.some((s) => s.parentId === section.id && hasLesson(s))) {
      setContentsShown(false)
      requestAnimationFrame(() => {
        document.getElementById(`sectiune-${section.id}`)?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
      })
      return
    }
    const index = photoIndexOf(section.bookPage, page.bookPage, page.photos.length)
    if (index !== null && !offline) setViewing(index)
  }

  /** The teacher shows the written-out lesson to the students, or hides it again. */
  function toggleShown() {
    if (!lesson || !page) return
    const published = !lesson.published
    setShowing(true)
    showEnChapterLesson(page.id, published)
      .then(() => setLesson((l) => ({ ...l, published })))
      .catch((e) => setError(errorMessage(e)))
      .finally(() => setShowing(false))
  }

  /** The teacher has read a flagged page: it no longer holds the chapter back. */
  function pageReviewed(photoId: number) {
    if (!lesson || !page) return
    markEnLessonPageReviewed(page.id, photoId)
      .then(() => setLesson((l) => ({
        ...l,
        needsReview: Math.max(0, l.needsReview - 1),
        pages: l.pages.map((p) => (p.photoId === photoId ? { ...p, needsReview: false, reviewNote: null } : p)),
      })))
      .catch((e) => setError(errorMessage(e)))
  }

  // V77: shown only whole and checked (the server refuses otherwise; the button says so first).
  const lessonMissing = lesson ? Math.max(0, lesson.photoCount - lesson.pages.length) : 0
  const lessonReady = lesson !== null && lessonMissing === 0 && lesson.needsReview === 0

  // The written-out page a "pagina N" link points at (the first one, when two sources print the same number).
  const lessonPageId = lesson && wantedPage !== null
    ? lesson.pages.find((p) => p.bookPage === wantedPage)?.photoId ?? null
    : null

  // Arriving from a link to a page of the book: the lesson opens at that page, once.
  useEffect(() => {
    if (lessonPageId === null || pageOpenedFor.current === wantedPage) return
    pageOpenedFor.current = wantedPage
    setLessonOpenFor(chapterId)
    setLinkedPage(lessonPageId)
  }, [lessonPageId, wantedPage, chapterId])

  // Once the lesson has opened and the chapter is on screen (they arrive in either order): scroll to that page, once.
  const scrolledTo = useRef<number | null>(null)
  useEffect(() => {
    if (linkedPage === null || !lessonOpen || !page || scrolledTo.current === linkedPage) return
    const target = document.getElementById(`pagina-${linkedPage}`)
    if (!target) return
    scrolledTo.current = linkedPage
    // Straight there (arriving from a link, not reading along): a smooth scroll that long can be cut short.
    target.scrollIntoView?.({ block: 'start' })
  }, [linkedPage, lessonOpen, page])

  // Arriving from a link to a section: go to it, once - unless the link's page of the book is written out above.
  useEffect(() => {
    if (!page || wantedSection === null || openedFor.current === wantedSection) return
    if (wantedPage !== null && (!lessonSettled || lessonPageId !== null)) return
    const section = page.sections.find((s) => s.id === wantedSection)
    if (!section) return
    openedFor.current = wantedSection
    openSection(section)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, wantedSection, wantedPage, lessonSettled, lessonPageId])

  if (page && page.rootId !== page.id) {
    const pageOfBook = wantedPage !== null ? `&pagina=${wantedPage}` : ''
    return <Navigate to={withReturn(`/capitole/${page.rootId}?sectiune=${page.id}${pageOfBook}`, back)} replace />
  }

  const figures = page ? figuresOf(page.code) : []
  const photoUrls = page ? page.photos.map((p) => enChapterPhotoUrl(page.id, p.id)) : []
  const sections = page?.sections ?? []
  const pointsOf = (parent: EnSection) => sections.filter((s) => s.parentId === parent.id)
  // A heading is shown when its section, or a point under it, has text or a clip.
  const hasText = (s: EnSection) => hasLesson(s) || pointsOf(s).some(hasLesson)
  const chapters = page ? sections.filter((s) => s.parentId === page.id && hasText(s)) : []
  const written = sections.filter(hasLesson)
  const empty = page && !page.notes && written.length === 0 && page.photos.length === 0 && page.examples.length === 0
    && !page.videoId
  const bookPageOf = (n: number) => (page?.bookPage != null ? page.bookPage + n - 1 : n)
  // The book's pages are only for checking the text against: always behind "Vezi mai mult", the lesson reads first.
  // With no written text yet the contents show straight away; with text they wait behind a button too.
  const photosOpen = photosShown && !offline
  const contentsOpen = contentsShown || written.length === 0
  const photoUrl = page ? (photoId: number) => enChapterPhotoUrl(page.id, photoId) : undefined
  // The text repeats the chapter's name on its first line; the page title says it already.
  const pageNotes = page?.notes ? withoutRepeatedTitle(page.notes, page.title) : ''

  return (
    <Page width="read">
      <PageHeader
        title={page ? `${page.code} · ${page.title}` : 'Capitol EN'}
        breadcrumbs={[{ label: 'Capitole EN', to: '/capitole' }, ...(page ? [{ label: page.code }] : [])]}
      />
      {back && (
        <Button variant="outline" size="sm" onClick={() => backToTest(back, navigate)} data-testid="back-to-test">
          ← {returnLabel(back)}
        </Button>
      )}
      <OfflineStrip since={offlineSince}>Pozele și exercițiile au nevoie de internet.</OfflineStrip>
      {error && <ErrorState message={error} />}
      {!page && !error && <LoadingCards />}
      {empty && <p className="text-muted-foreground">Profesorul n-a pus încă materia pentru acest capitol.</p>}

      {pageNotes.trim() !== '' && (
        <Card className="py-0">
          <CardContent className="py-5">
            <MarkdownText photoUrl={photoUrl} headingLevel={2} speakable>{pageNotes}</MarkdownText>
          </CardContent>
        </Card>
      )}

      {page && !offline && <VideoLink videoId={page.videoId} label="Vezi lecția video" />}

      {page && sections.length > 0 && (
        <HomeSection title="Cuprins">
          {written.length > 0 && (
            <Button variant="outline" size="sm" onClick={() => setContentsShown((s) => !s)} aria-expanded={contentsOpen}>
              {contentsOpen ? 'Ascunde cuprinsul' : `Arată cuprinsul (${sections.length})`}
            </Button>
          )}
          {contentsOpen && (
            <ul className="space-y-0.5">
              {sections.map((section) => {
                const index = photoIndexOf(section.bookPage, page.bookPage, page.photos.length)
                const nested = section.parentId !== page.id
                const available = hasText(section) || index !== null
                const label = headingOf(section, sections)
                return (
                  <li key={section.id} className={nested ? 'pl-6 text-sm' : 'font-medium'}>
                    {available ? (
                      <button
                        type="button"
                        onClick={() => openSection(section)}
                        className="flex min-h-9 w-full items-baseline justify-between gap-3 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <span>{label}</span>
                        {section.bookPage !== null && (
                          <span className="shrink-0 text-xs text-muted-foreground">pag. {section.bookPage}</span>
                        )}
                      </button>
                    ) : (
                      <span className="block px-2 py-1.5 text-muted-foreground">{label}</span>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </HomeSection>
      )}

      {chapters.length > 0 && (
        <HomeSection title="Materia">
          <div className="space-y-2">
            {chapters.map((chapter) => (
              <section key={chapter.id} id={`sectiune-${chapter.id}`} className="scroll-mt-4 pt-8">
                <h3
                  className="border-b border-green-700/40 pb-1 font-bold text-green-700 dark:text-green-400"
                  style={{ fontFamily: SERIF, fontSize: '16pt' }}
                >
                  {headingOf(chapter, sections)}
                </h3>
                {chapter.notes && (
                  <div className="mt-3">
                    <MarkdownText photoUrl={photoUrl} headingLevel={4}>{chapter.notes}</MarkdownText>
                  </div>
                )}
                {!offline && chapter.videoId && <div className="mt-3"><VideoLink videoId={chapter.videoId} /></div>}
                <div className="space-y-8 pt-6">
                  {pointsOf(chapter).filter(hasLesson).map((point) => {
                    const index = photoIndexOf(point.bookPage, page!.bookPage, page!.photos.length)
                    return (
                      <article key={point.id} id={`sectiune-${point.id}`} className="scroll-mt-4 space-y-2">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <h4 className="text-base font-semibold">{headingOf(point, sections)}</h4>
                          {index !== null && (
                            <Button size="sm" variant="ghost" disabled={offline} onClick={() => setViewing(index)}>
                              Vezi pagina {point.bookPage} din carte
                            </Button>
                          )}
                        </div>
                        {point.notes && <MarkdownText photoUrl={photoUrl} headingLevel={5}>{point.notes}</MarkdownText>}
                        {!offline && <VideoLink videoId={point.videoId} />}
                      </article>
                    )
                  })}
                </div>
              </section>
            ))}
          </div>
        </HomeSection>
      )}

      {page && teacher && page.parentId === null && <LessonRunPanel chapterId={page.id} />}

      {page && <WrittenLessonSection chapterId={page.id} teacher={teacher} photoUrl={photoUrl} />}

      {page && <LessonChecks key={`verificare-${page.id}`} chapterId={page.id} />}

      {page && lesson && lesson.pages.length > 0 && (
        <HomeSection title="Lecția completă">
          <p className="text-sm text-muted-foreground">
            Paginile cărții scrise ca text, cu figurile desenate din nou de aplicație.
            {teacher && !lesson.published && ' Elevii n-o văd încă: citește-o și arat-o când e bună.'}
          </p>
          {teacher && (lessonMissing > 0 || lesson.needsReview > 0) && (
            <p className="text-sm font-medium text-warning-foreground">
              {`${lesson.pages.length} din ${lesson.photoCount} pagini scrise`}
              {lesson.needsReview > 0 ? `, ${lesson.needsReview} de revizuit.` : '.'}
            </p>
          )}
          {teacher && lesson.pendingDrawings > 0 && (
            <p className="text-sm text-muted-foreground">
              <Link to={`/admin/en-chapters/desene?capitol=${page.id}`} className="font-medium text-primary underline underline-offset-4">
                {lesson.pendingDrawings === 1 ? 'Un desen așteaptă să-l aprobi' : `${roCount(lesson.pendingDrawings, 'desen', 'desene')} așteaptă să le aprobi`}
              </Link>
              . Până atunci, în lecție scrie la ce pagină din carte e figura.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => setLessonOpenFor(lessonOpen ? null : chapterId)} aria-expanded={lessonOpen}>
              {lessonOpen ? 'Ascunde lecția completă' : `Citește lecția completă (${lesson.pages.length} pagini)`}
            </Button>
            {teacher && (
              <Button
                size="sm"
                variant={lesson.published ? 'outline' : 'default'}
                disabled={showing || (!lesson.published && !lessonReady)}
                title={!lesson.published && !lessonReady ? 'Se poate arăta după ce toate paginile sunt scrise și verificate.' : undefined}
                onClick={toggleShown}
              >
                {lesson.published ? 'Ascunde-o elevilor' : 'Arată-o elevilor'}
              </Button>
            )}
          </div>
          {lessonOpen && (
            <LessonPages chapterId={page.id} pages={lesson.pages} linkedPage={linkedPage} photoUrl={photoUrl}
              photoIndexOf={(photoId) => page.photos.findIndex((p) => p.id === photoId)} onOpenPhoto={setViewing}
              reviewOf={(written) => teacher && written.needsReview && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-warning/60 bg-warning-soft px-3 py-2 text-sm">
                  <span>{`De revizuit: ${written.reviewNote ?? 'compară pagina cu cartea'}`}</span>
                  <Button size="sm" variant="outline" onClick={() => pageReviewed(written.photoId)}>Am verificat pagina</Button>
                </div>
              )} />
          )}
        </HomeSection>
      )}

      {figures.length > 0 && (
        <HomeSection title="Mișcă figura">
          {figures.map((Figure, i) => (
            <Suspense key={i} fallback={<LoadingCards cards={1} />}><Figure /></Suspense>
          ))}
        </HomeSection>
      )}

      {page && page.photos.length > 0 && (
        <HomeSection title="Paginile cărții">
          <Button variant="outline" size="sm" disabled={offline} onClick={() => setPhotosShown((s) => !s)} aria-expanded={photosOpen}>
            {photosOpen ? 'Ascunde paginile cărții' : `Vezi mai mult: paginile cărții (${page.photos.length})`}
          </Button>
          {photosOpen && (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {photoUrls.map((url, i) => (
                  <button
                    key={url}
                    type="button"
                    onClick={() => setViewing(i)}
                    className="overflow-hidden rounded-lg border bg-white outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    <img src={url} alt={`Materia, pagina ${bookPageOf(i + 1)}`} className="aspect-[3/4] w-full object-cover object-top" />
                  </button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">Apasă pe o pagină ca s-o vezi mare.</p>
            </>
          )}
        </HomeSection>
      )}

      {page && page.examples.length > 0 && (
        <HomeSection title="Modele rezolvate">
          <div className="space-y-3">
            {page.examples.map((example, i) => (
              <ExampleCard key={example.id} chapterId={page.id} example={example} number={i + 1} />
            ))}
          </div>
        </HomeSection>
      )}

      {/* Not a dead end: back to where the student came from, on to the next chapter, or to all of them. */}
      {page && (
        <nav aria-label="Mai departe" className="flex flex-wrap items-center gap-2 border-t pt-5">
          {back && fromPlan ? (
            // The plan reads the tick as soon as it opens, so the step is saved first.
            <Button variant="outline" size="sm" disabled={leaving || offline} data-testid="lesson-read-back-to-plan" onClick={() => {
              setLeaving(true)
              void markStepBeforeLeaving(page.id, 'LESSON').then(() => backToTest(back, navigate))
            }}>
              ← Am citit, înapoi la plan
            </Button>
          ) : back ? (
            <Button variant="outline" size="sm" onClick={() => backToTest(back, navigate)}>
              ← {returnLabel(back)}
            </Button>
          ) : (
            cameFromApp && (
              <Button variant="outline" size="sm" onClick={() => navigate(-1)}>
                ← Înapoi
              </Button>
            )
          )}
          {student && offline && <Button size="sm" disabled>Exersează capitolul</Button>}
          {student && !offline && (
            <Link
              to={withReturn(`/capitole/${page.id}/exersare`, back)}
              data-testid="chapter-practice"
              className={buttonVariants({ size: 'sm' })}
              // Going on to the practice after the theory: the lesson counts as read for the plan.
              onClick={() => void markStudyPlanStep(page.id, 'LESSON').catch(() => undefined)}
            >
              Exersează capitolul
            </Link>
          )}
          {(previous || next) && (
            // The neighbours as two wide links: the chapter's name wraps instead of being cut on a phone.
            <div className="grid w-full gap-2 sm:grid-cols-2">
              {previous ? (
                <ChapterStep to={withReturn(`/capitole/${previous.id}`, back)} direction="previous" chapter={previous} />
              ) : <span className="hidden sm:block" />}
              {next && <ChapterStep to={withReturn(`/capitole/${next.id}`, back)} direction="next" chapter={next} />}
            </div>
          )}
          <Link to="/capitole" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
            Toate capitolele EN
          </Link>
        </nav>
      )}

      <PhotoViewer
        urls={photoUrls}
        alt={(n) => `Materia, pagina ${bookPageOf(n)}`}
        title={(n) => (page?.bookPage != null ? `Pagina ${bookPageOf(n)} din carte` : `Pagina ${n} din ${photoUrls.length}`)}
        index={viewing}
        onIndexChange={setViewing}
        onClose={() => setViewing(null)}
      />
    </Page>
  )
}
