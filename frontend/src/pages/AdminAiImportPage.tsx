import { Page } from '@/components/Page'
import { useEffect, useMemo, useRef, useState, type ClipboardEvent } from 'react'
import { LoadFailed } from '@/components/LoadFailed'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { MathContent } from '@/components/MathContent'
import { PageHeader } from '@/components/PageHeader'
import { PhotoPages } from '@/components/PhotoPages'
import { useConfirm } from '@/components/useConfirm'
import { EnChapterSelect } from '@/components/EnChapterSelect'
import {
  aiImportPageUrl,
  createAiImport,
  createQuizFromAiImport,
  discardAiImport,
  getAiImport,
  getAiGradingSettings,
  getAiImportSettings,
  listAiImports,
  listChapterOptions,
  listEnChapters,
  type EnChapterSummary,
  listClasses,
  publishAndAssign,
  retryAiImport,
  type AiImport,
  type AiImportSettings,
  type ChapterOption,
  type QuizItemType,
  type SchoolClass,
} from '@/lib/api'
import {
  boxToPhoto, draftPlaces, draftPoints, draftProblems, forgetReview, loadReview, photoToBox, saveReview, toBaremQuestion,
  toDrafts, toFigureInputs, toItemInputs, withQuestionBarem, type DraftItem, type DraftPart,
} from '@/lib/aiImport'
import { QuestionBaremReader } from '@/components/QuestionBaremReader'
import { FigureCropEditor } from '@/components/FigureCropEditor'
import { PhotoCrop } from '@/components/PhotoCrop'
import { defaultHomeworkDue, localInputToIso } from '@/lib/assignments'
import { errorMessage } from '@/lib/errors'
import { formatDate, optionLetter, roCount } from '@/lib/format'
import { shrinkImage, UPLOAD_SIDE } from '@/lib/image'
import { checkPhoto, PHOTO_PROBLEM_TEXT, type PhotoProblem } from '@/lib/photoCheck'
import { pdfPageImages, PdfTimeoutError } from '@/lib/pdfPages'
import { LoadingCards } from '@/components/LoadingCards'
import { selectClass } from '@/lib/formClasses'

/** How often the page asks whether the pages have been read. */
const POLL_MS = 2000
/** AiImportService.MAX_PDF_BYTES: a PDF the browser cannot draw is sent as it is only below this. */
const SERVER_PDF_LIMIT = 30 * 1024 * 1024
// A photo goes up large: the drawings are cut out of it, so they stay sharp when zoomed. The server reads a smaller
// copy with the AI, so this costs no tokens. Too big for the server, it goes again more compressed.
const IMPORT_SIDE = 3200
const IMPORT_QUALITY = 0.92
// under the server's 4 MB, with room: it re-encodes the photo and may come out a little larger
const PAGE_SIZE_LIMIT = 3.5 * 1024 * 1024

async function importPhoto(file: File): Promise<File> {
  const large = await shrinkImage(file, IMPORT_SIDE, IMPORT_QUALITY)
  return underPageLimit(large)
}

/** A page too big for the server goes again more compressed, at the same size. */
const underPageLimit = (page: File): Promise<File> =>
  page.size <= PAGE_SIZE_LIMIT ? Promise.resolve(page) : shrinkImage(page, IMPORT_SIDE, 0.8)

/**
 * PDF pages drawn as large as photos, so a small drawing cut out of them stays legible. Too slow to draw that large
 * (the browser has 30 seconds), they are drawn again at the size the AI reads.
 */
async function drawPdfPages(file: File, limit: number): Promise<File[]> {
  const draw = async (side: number, quality: number) => {
    const drawn: File[] = []
    for await (const page of pdfPageImages(file, side, quality, limit)) drawn.push(page.file)
    return drawn
  }
  try {
    return await Promise.all((await draw(IMPORT_SIDE, IMPORT_QUALITY)).map(underPageLimit))
  } catch (e) {
    if (e instanceof PdfTimeoutError) return draw(UPLOAD_SIDE, 0.85)
    throw e
  }
}

/** Large pages over the request cap all go again at the size the AI reads: the import still goes through. */
async function withinRequestBudget(pages: File[]): Promise<File[]> {
  const bytes = (files: File[]) => files.reduce((sum, f) => sum + f.size, 0)
  if (bytes(pages) <= REQUEST_BUDGET) return pages
  const smaller = await Promise.all(pages.map((f) => (isPdf(f) ? f : shrinkImage(f, UPLOAD_SIDE, 0.85))))
  if (bytes(smaller) > SERVER_REQUEST_LIMIT) throw new Error('Paginile sunt prea mari pentru o singură trimitere. Trimite mai puține odată.')
  return smaller
}

/** A PDF (scanned pages): sent as it is, the server renders its pages. Some browsers leave its type empty. */
const isPdf = (f: File) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')

// A single born-digital PDF (an official EN paper is well under 1 MB) also goes up as it is, next to the pages drawn
// here, so the server can read its text with no AI call (app.ai.savings.text-layer). Kept small: the request has a cap.
const SOURCE_PDF_LIMIT = 8 * 1024 * 1024
// The server refuses a request over 35 MB (spring.servlet.multipart.max-request-size): the extra PDF must never be
// what pushes the pages over it, or the whole import fails instead of just going to the AI.
const REQUEST_BUDGET = 30 * 1024 * 1024
const SERVER_REQUEST_LIMIT = 35 * 1024 * 1024

/** The one PDF the pages were drawn from, when that is all the teacher chose and it was drawn here. */
function sourcePdfOf(files: File[], sent: File[]): File | null {
  if (files.length !== 1 || !isPdf(files[0]) || files[0].size > SOURCE_PDF_LIMIT) return null
  if (sent.includes(files[0])) return null // sent as it is: the server already has it
  const pagesBytes = sent.reduce((sum, f) => sum + f.size, 0)
  return pagesBytes + files[0].size <= REQUEST_BUDGET ? files[0] : null
}

/** What goes up: clean photos or PDF pages rendered within the browser's size, page-count and time limits. */
async function pagesToSend(files: File[], limit: number): Promise<File[]> {
  const out: File[] = []
  for (const file of files) {
    if (!isPdf(file)) {
      if (out.length >= limit) throw new Error(`Poți trimite cel mult ${limit} pagini odată.`)
      out.push(await importPhoto(file))
      continue
    }
    let drawn: File[]
    try {
      drawn = await drawPdfPages(file, limit - out.length)
    } catch (e) {
      // Too big, too many pages, not a PDF or too slow: say so. Anything else is this browser failing to draw a valid
      // PDF - then it goes as it is and the server renders it, within its own size, page and time limits.
      if ((e as Error)?.name === 'PdfProcessingError' || file.size > SERVER_PDF_LIMIT) throw e
      if (out.length >= limit) throw new Error(`Poți trimite cel mult ${limit} pagini odată.`)
      out.push(file)
      continue
    }
    out.push(...drawn)
  }
  return withinRequestBudget(out)
}

const STATUS_LABEL: Record<AiImport['status'], string> = {
  QUEUED: 'În așteptare',
  RUNNING: 'Se citește',
  DONE: 'Citit',
  FAILED: 'Eșuat',
}

/** "12 octombrie 2026": the default title names the day the pages were photographed. */
const DAY = new Intl.DateTimeFormat('ro-RO', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Bucharest' })

const crumbs = (last: string) => [{ label: 'Teste', to: '/admin/quizzes' }, { label: last }]

/**
 * Faza 3: a quiz from photographed textbook pages. Without an id: pick 1-5 pages and send them (plus the recent
 * imports). With one: wait while they are read, then review every question - fix the text, mark each grilă's right
 * answer (the AI never guesses it), drop what is not wanted - and make a DRAFT quiz.
 */
export function AdminAiImportPage() {
  const { importId: importIdParam } = useParams<{ importId?: string }>()
  const importId = importIdParam === undefined ? null : Number(importIdParam)
  const [classes, setClasses] = useState<SchoolClass[]>([])
  const [chapters, setChapters] = useState<ChapterOption[]>([])
  const [enChapters, setEnChapters] = useState<EnChapterSummary[]>([])
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const fail = () => setFailed(true)
    listClasses().then(setClasses).catch(fail)
    listChapterOptions().then(setChapters).catch(fail)
    listEnChapters().then(setEnChapters).catch(fail) // only the EN chapter choice is missing without it
  }, [attempt])

  return (
    <Page width="read">
      {failed && (
        <LoadFailed message="Clasele sau capitolele nu s-au încărcat." onRetry={() => { setFailed(false); setAttempt((n) => n + 1) }} />
      )}
      {importId === null
        ? <UploadView classes={classes} chapters={chapters} />
        : <ImportView key={importId} id={importId} classes={classes} chapters={chapters} enChapters={enChapters} />}
    </Page>
  )
}

// ---------- Step 1: choose the pages ----------

function UploadView({ classes, chapters }: { classes: SchoolClass[]; chapters: ChapterOption[] }) {
  const navigate = useNavigate()
  const [settings, setSettings] = useState<AiImportSettings | null>(null)
  const [recent, setRecent] = useState<AiImport[]>([])
  const [recentFailed, setRecentFailed] = useState(false)
  const [pages, setPages] = useState<File[]>([])
  const [classId, setClassId] = useState<number | null>(null)
  const [chapterId, setChapterId] = useState<number | null>(null)
  const [onlyTextbook, setOnlyTextbook] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // what looks wrong with a chosen photo (blurred, dark): shown under it, before anything is sent or counted
  const [problems, setProblems] = useState<Map<File, PhotoProblem>>(() => new Map())
  const gallery = useRef<HTMLInputElement>(null)
  const camera = useRef<HTMLInputElement>(null)

  useEffect(() => {
    getAiImportSettings().then(setSettings).catch((e) => setError(errorMessage(e)))
    listAiImports().then(setRecent).catch(() => setRecentFailed(true))
  }, [])

  const previews = useMemo(() => pages.map((p) => (isPdf(p) ? '' : URL.createObjectURL(p))), [pages])
  useEffect(() => () => previews.forEach((url) => url && URL.revokeObjectURL(url)), [previews])
  const hasPdf = pages.some(isPdf)

  const maxPages = settings?.maxPages ?? 12
  const leftToday = settings ? Math.max(0, settings.dailyPageLimit - settings.pagesUsedToday) : 0
  const chapterChoices = classId === null ? chapters : chapters.filter((c) => c.schoolClassId === classId)

  function add(files: FileList | File[] | null) {
    if (!files) return
    // Photos, and scanned PDFs as they are: the server turns each PDF page into an image (and counts those pages).
    const images = Array.from(files).filter((f) => f.type.startsWith('image/') || isPdf(f))
    setError(images.length + pages.length > maxPages ? `Poți trimite cel mult ${maxPages} pagini odată.` : null)
    setPages((current) => [...current, ...images].slice(0, maxPages))
    for (const image of images) {
      if (isPdf(image)) continue
      void checkPhoto(image).then((problem) => {
        if (problem) setProblems((current) => new Map(current).set(image, problem))
      })
    }
  }

  function onPaste(e: ClipboardEvent<HTMLDivElement>) {
    if (e.clipboardData.files.length === 0) return
    e.preventDefault()
    add(e.clipboardData.files)
  }

  async function send() {
    setBusy(true)
    setError(null)
    try {
      const shrunk = await pagesToSend(pages, maxPages)
      if (shrunk.length > maxPages) {
        setError(`PDF-ul are mai multe pagini decât se pot trimite odată (cel mult ${maxPages}).`)
        setBusy(false)
        return
      }
      const created = await createAiImport(shrunk, classId, chapterId, sourcePdfOf(pages, shrunk))
      navigate(`/admin/quizzes/ai-import/${created.id}`)
    } catch (e) {
      setError(errorMessage(e))
      setBusy(false)
    }
  }

  if (settings && !settings.enabled) {
    return (
      <>
        <PageHeader title="Test din poze" breadcrumbs={crumbs('Din poze')} />
        <p className="text-muted-foreground">Citirea testelor din poze nu e pornită pe acest server.</p>
      </>
    )
  }

  return (
    <div className="space-y-4" onPaste={onPaste}>
      <PageHeader
        title="Test din poze"
        breadcrumbs={crumbs('Din poze')}
        description={`Fotografiază până la ${maxPages} pagini din manual sau culegere, sau încarcă un PDF, de exemplu un subiect EN întreg. Le citim, verifici fiecare exercițiu, marchezi răspunsurile corecte și primești un test ciornă.`}
      />

      <Card>
        <CardContent className="space-y-4 pt-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-2">
              <Label htmlFor="ai-class">Clasa</Label>
              <select id="ai-class" className={selectClass} value={classId ?? ''}
                      onChange={(e) => { setClassId(e.target.value === '' ? null : Number(e.target.value)); setChapterId(null) }}>
                <option value="">Toți elevii</option>
                {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="ai-chapter">Capitolul (opțional)</Label>
              <select id="ai-chapter" className={selectClass} value={chapterId ?? ''}
                      onChange={(e) => setChapterId(e.target.value === '' ? null : Number(e.target.value))}>
                <option value="">Fără capitol</option>
                {chapterChoices.map((c) => <option key={c.id} value={c.id}>{c.schoolClassName} · {c.title}</option>)}
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => camera.current?.click()}
                      disabled={pages.length >= maxPages}>Fă o poză</Button>
              <Button type="button" variant="outline" size="sm" onClick={() => gallery.current?.click()}
                      disabled={pages.length >= maxPages}>Alege poze sau PDF</Button>
              <span className="self-center text-xs text-muted-foreground">sau lipește (Ctrl+V) o captură</span>
            </div>
            <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden"
                   data-testid="ai-camera" onChange={(e) => { add(e.target.files); e.target.value = '' }} />
            <input ref={gallery} type="file" accept="image/*,application/pdf,.pdf" multiple className="hidden"
                   data-testid="ai-gallery" onChange={(e) => { add(e.target.files); e.target.value = '' }} />
            {pages.length > 0 && (
              <ul className="flex flex-wrap gap-3" aria-label="Paginile alese">
                {pages.map((page, i) => (
                  <li key={`${i}-${page.name}`} className="space-y-1">
                    {isPdf(page) ? (
                      <div className="flex h-32 w-24 flex-col items-center justify-center gap-1 rounded-lg border bg-muted p-2 text-center">
                        <span aria-hidden="true" className="text-2xl">📄</span>
                        <span className="line-clamp-3 text-xs break-all">{page.name}</span>
                      </div>
                    ) : (
                      <img src={previews[i]} alt={`Pagina ${i + 1}`} className="h-32 rounded-lg border object-contain" />
                    )}
                    {problems.has(page) && (
                      <p role="status" data-testid="ai-photo-problem" className="max-w-40 text-xs text-warning-foreground">
                        {PHOTO_PROBLEM_TEXT[problems.get(page)!]}
                      </p>
                    )}
                    <Button type="button" variant="ghost" size="xs" aria-label={`Scoate pagina ${i + 1}`}
                            onClick={() => setPages(pages.filter((p) => p !== page))}>Scoate</Button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={onlyTextbook} onChange={(e) => setOnlyTextbook(e.target.checked)} />
            <span>Pozele sunt doar pagini din manual sau culegere — fără lucrări ale elevilor, nume sau fețe.</span>
          </label>

          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" onClick={() => void send()}
                    disabled={busy || pages.length === 0 || !onlyTextbook || pages.length > leftToday}>
              {busy ? 'Se trimite...' : hasPdf
                ? `Citește ${roCount(pages.length, 'fișier', 'fișiere')}`
                : `Citește ${roCount(pages.length, 'pagină', 'pagini')}`}
            </Button>
            {settings && (
              <span className="text-xs text-muted-foreground">
                Azi mai poți trimite {roCount(leftToday, 'pagină', 'pagini')} (din {settings.dailyPageLimit}).
              </span>
            )}
          </div>
        </CardContent>
      </Card>

      {recentFailed && (
        <LoadFailed
          message="Citirile recente nu s-au încărcat."
          onRetry={() => {
            setRecentFailed(false)
            listAiImports().then(setRecent).catch(() => setRecentFailed(true))
          }}
        />
      )}
      {recent.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-medium">Citiri recente</h2>
          <ul className="divide-y rounded-lg border">
            {recent.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                <span>
                  {formatDate(r.createdAt)} · {roCount(r.pageCount, 'pagină', 'pagini')} · {STATUS_LABEL[r.status]}
                  {r.itemCount !== null && ` · ${roCount(r.itemCount, 'exercițiu', 'exerciții')}`}
                </span>
                {r.quizId !== null
                  ? <Link className="underline" to={`/admin/quizzes/${r.quizId}`}>Testul creat</Link>
                  : <Link className="underline" to={`/admin/quizzes/ai-import/${r.id}`}>Deschide</Link>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

// ---------- Step 2 and 3: wait, then review ----------

function ImportView({ id, classes, chapters, enChapters }: {
  id: number
  classes: SchoolClass[]
  chapters: ChapterOption[]
  enChapters: EnChapterSummary[]
}) {
  const navigate = useNavigate()
  const { confirm, dialog: confirmDialog } = useConfirm()
  const [ai, setAi] = useState<AiImport | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const waiting = ai === null || ai.status === 'QUEUED' || ai.status === 'RUNNING'
  useEffect(() => {
    if (!waiting) return
    let cancelled = false
    // The first load at once, then one more every POLL_MS while the pages are still being read.
    const timer = setTimeout(() => {
      getAiImport(id)
        .then((next) => !cancelled && setAi(next))
        .catch((e) => !cancelled && setError(errorMessage(e)))
    }, ai === null ? 0 : POLL_MS)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [id, ai, waiting])

  async function retry() {
    setBusy(true)
    setError(null)
    try {
      setAi(await retryAiImport(id))
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  async function discard() {
    const yes = await confirm({
      title: 'Renunți la aceste pagini?',
      body: 'Pozele și exercițiile citite se șterg.',
      confirmLabel: 'Renunță',
      destructive: true,
    })
    if (!yes) return
    try {
      await discardAiImport(id)
      navigate('/admin/quizzes/ai-import')
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader title="Test din poze" breadcrumbs={[{ label: 'Teste', to: '/admin/quizzes' },
        { label: 'Din poze', to: '/admin/quizzes/ai-import' }, { label: 'Verificare' }]} />
      {confirmDialog}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {ai === null && !error && <LoadingCards />}
      {ai !== null && waiting && (
        <Card>
          <CardContent className="space-y-2 pt-4" role="status">
            <p className="font-medium">{ai.pageCount === 1 ? 'Se citește pagina' : `Se citesc ${roCount(ai.pageCount, 'pagină', 'pagini')}`}...</p>
            {ai.pageCount > 1 && (ai.pagesRead ?? 0) > 0 && (
              <>
                <p className="text-sm" data-testid="ai-progress">Am citit {ai.pagesRead} din {ai.pageCount}.</p>
                <progress className="h-2 w-full" max={ai.pageCount} value={ai.pagesRead} aria-label="Pagini citite" />
              </>
            )}
            <p className="text-sm text-muted-foreground">De obicei durează 1–2 minute (un test întreg de 4–5 pagini, spre 2 minute). Poți lăsa pagina deschisă.</p>
          </CardContent>
        </Card>
      )}
      {ai?.status === 'FAILED' && (
        <Card>
          <CardContent className="space-y-3 pt-4">
            <p role="alert" className="text-destructive">{ai.error ?? 'Citirea a eșuat.'}</p>
            <div className="flex flex-wrap gap-2">
              {ai.pagesAvailable && <Button onClick={() => void retry()} disabled={busy}>Încearcă din nou</Button>}
              <Button variant="outline" onClick={() => void discard()}>Renunță</Button>
            </div>
          </CardContent>
        </Card>
      )}
      {ai?.status === 'DONE' && ai.quizId !== null && (
        <p>Testul a fost creat. <Link className="underline" to={`/admin/quizzes/${ai.quizId}`}>Deschide-l</Link>.</p>
      )}
      {ai?.status === 'DONE' && ai.quizId === null && ai.reusedFrom != null && (
        <div data-testid="ai-reused"
             className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-success/40 bg-success/10 p-3 text-sm">
          <p>Aceste pagini au mai fost citite: am refolosit citirea de atunci, fără cost AI.</p>
          {ai.pagesAvailable && (
            <Button size="sm" variant="outline" onClick={() => void retry()} disabled={busy}>Citește din nou cu AI</Button>
          )}
        </div>
      )}
      {ai?.status === 'DONE' && ai.quizId === null && ai.readWithoutAi && ai.reusedFrom == null && (
        <div data-testid="ai-text-layer"
             className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-success/40 bg-success/10 p-3 text-sm">
          <p>Am citit întrebările direct din textul PDF-ului, fără cost AI. Verifică-le mai jos înainte de a crea testul.</p>
          {ai.pagesAvailable && (
            <Button size="sm" variant="outline" onClick={() => void retry()} disabled={busy}>Citește din nou cu AI</Button>
          )}
        </div>
      )}
      {ai?.status === 'DONE' && ai.quizId === null && ai.items && (
        <Review ai={ai} classes={classes} chapters={chapters} enChapters={enChapters} onDiscard={() => void discard()} />
      )}
    </div>
  )
}

function Review({ ai, classes, chapters, enChapters, onDiscard }: {
  ai: AiImport
  classes: SchoolClass[]
  chapters: ChapterOption[]
  enChapters: EnChapterSummary[]
  onDiscard: () => void
}) {
  const navigate = useNavigate()
  // What the AI read, before any correction: to tell whether there is anything to keep, and to start over from.
  const pristine = useMemo(() => ({
    title: `Test din manual — ${DAY.format(new Date(ai.createdAt))}`,
    classId: ai.schoolClassId, chapterId: ai.chapterId, drafts: toDrafts(ai.items ?? []),
  }), [ai])
  const [restored] = useState(() => loadReview(ai.id, ai.finishedAt))
  const [showRestored, setShowRestored] = useState(restored !== null)
  const [title, setTitle] = useState(restored?.title ?? pristine.title)
  const [classId, setClassId] = useState<number | null>(restored ? restored.classId : pristine.classId)
  const [chapterId, setChapterId] = useState<number | null>(restored ? restored.chapterId : pristine.chapterId)
  const [drafts, setDrafts] = useState<DraftItem[]>(restored?.drafts ?? pristine.drafts)
  const [busy, setBusy] = useState(false)
  const dirty = useMemo(() => JSON.stringify({ title, classId, chapterId, drafts })
    !== JSON.stringify({ title: pristine.title, classId: pristine.classId, chapterId: pristine.chapterId, drafts: pristine.drafts }),
  [title, classId, chapterId, drafts, pristine])

  // Every correction is kept in this browser at once; leaving the tab with some asks first.
  useEffect(() => {
    if (dirty) saveReview(ai.id, { readAt: ai.finishedAt, title, classId, chapterId, drafts })
    else forgetReview(ai.id)
  }, [ai.id, ai.finishedAt, dirty, title, classId, chapterId, drafts])
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  // Checking against the paper: only the questions the AI flagged, and the page of the one being checked beside them.
  const [onlyWarned, setOnlyWarned] = useState(false)
  const [pageShown, setPageShown] = useState(drafts[0]?.page ?? 1)
  const warned = drafts.filter((d) => d.warnings.length > 0).length
  const pageUrl = ai.pagesAvailable ? (page: number) => aiImportPageUrl(ai.id, page) : null

  function startOver() {
    setTitle(pristine.title)
    setClassId(pristine.classId)
    setChapterId(pristine.chapterId)
    setDrafts(pristine.drafts)
    setShowRestored(false)
  }
  const [error, setError] = useState<string | null>(null)

  const [assign, setAssign] = useState(false)
  const [due, setDue] = useState(() => defaultHomeworkDue(Date.now()))
  // "Barem din poză (AI)" on Subiectul III problems: only when the server reads barems; the barem pages chosen once
  // stay here for every problem of the review (they are never uploaded whole, only the framed part).
  const [baremOn, setBaremOn] = useState(false)
  const [baremPhotos, setBaremPhotos] = useState<File[]>([])
  useEffect(() => {
    let stopped = false
    getAiGradingSettings().then((s) => { if (!stopped) setBaremOn(s.enabled) }).catch(() => {})
    return () => { stopped = true }
  }, [])

  const problems = draftProblems(drafts)
  const kept = drafts.filter((d) => d.include).length
  // Publishing (and so homework) waits for every grilă's answer: the barem can still give it after the test is made.
  const unanswered = drafts.filter((d) => d.include && d.type === 'SINGLE_CHOICE'
    && (d.correct === null || (d.options[d.correct] ?? '').trim() === '')).length
  const homeworkClass = classes.find((c) => c.id === classId) ?? null
  const canAssign = homeworkClass !== null && unanswered === 0
  const assigning = assign && canAssign
  const places = draftPlaces(drafts)
  const chapterChoices = classId === null ? chapters : chapters.filter((c) => c.schoolClassId === classId)
  const update = (key: number, change: Partial<DraftItem>) =>
    setDrafts((current) => current.map((d) => (d.key === key ? { ...d, ...change } : d)))

  async function create() {
    setError(null)
    if (assigning && Date.parse(localInputToIso(due)) <= Date.now()) {
      setError('Termenul trebuie să fie în viitor.')
      return
    }
    setBusy(true)
    let quizId: number
    try {
      quizId = await createQuizFromAiImport(ai.id, {
        title: title.trim(), schoolClassId: classId, chapterId, items: toItemInputs(drafts, enChapters),
        figures: toFigureInputs(drafts),
      })
    } catch (e) {
      setError(errorMessage(e))
      setBusy(false)
      return
    }
    forgetReview(ai.id) // in the test now
    if (!assigning) {
      navigate(`/admin/quizzes/${quizId}`)
      return
    }
    // The test exists by now: whatever the homework's fate, the teacher goes on in its editor (not here, where
    // trying again would make a second test).
    try {
      const assigned = await publishAndAssign(quizId, { schoolClassId: homeworkClass!.id, dueAt: localInputToIso(due) })
      navigate(`/admin/quizzes/${quizId}`, { state: { notice: {
        text: `„${title.trim()}” e publicat și dat ca temă clasei ${assigned.schoolClassName}, termen ${formatDate(assigned.dueAt)}.`,
        homework: true,
      } } })
    } catch (e) {
      navigate(`/admin/quizzes/${quizId}`, { state: { notice: {
        text: `Testul e creat, dar nu l-am dat ca temă: ${errorMessage(e)}`, homework: false, warn: true,
      } } })
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Am găsit {roCount(drafts.length, 'exercițiu', 'exerciții')}. Verifică textul cu poza alături și debifează ce nu
        vrei în test. Răspunsul corect al grilelor îl poți bifa acum sau îl pune baremul după ce creezi testul („Barem din
        poze” în pagina testului).
      </p>
      {showRestored && dirty && (
        <div role="status" data-testid="ai-restored"
             className="flex flex-wrap items-center gap-2 rounded-lg border border-info/40 bg-info/10 p-3 text-sm">
          <span className="mr-auto">Am păstrat modificările tale de data trecută. Nu sunt încă într-un test.</span>
          <Button type="button" size="xs" variant="outline" onClick={startOver}>Pornește de la citirea AI</Button>
        </div>
      )}
      {ai.pagesAvailable && (
        <details className="rounded-lg border p-3 lg:hidden" open>
          <summary className="cursor-pointer text-sm font-medium">Pozele ({ai.pageCount})</summary>
          <div className="mt-3">
            <PhotoPages urls={Array.from({ length: ai.pageCount }, (_, i) => aiImportPageUrl(ai.id, i + 1))}
                        alt={(page) => `Pagina ${page} din manual`} />
          </div>
        </details>
      )}

      <Card>
        <CardContent className="grid gap-3 pt-4 sm:grid-cols-3">
          <div className="flex flex-col gap-2 sm:col-span-3">
            <Label htmlFor="ai-title">Titlul testului</Label>
            <Input id="ai-title" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="ai-review-class">Clasa</Label>
            <select id="ai-review-class" className={selectClass} value={classId ?? ''}
                    onChange={(e) => { setClassId(e.target.value === '' ? null : Number(e.target.value)); setChapterId(null) }}>
              <option value="">Toți elevii</option>
              {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div className="flex flex-col gap-2 sm:col-span-2">
            <Label htmlFor="ai-review-chapter">Capitolul</Label>
            <select id="ai-review-chapter" className={selectClass} value={chapterId ?? ''}
                    onChange={(e) => setChapterId(e.target.value === '' ? null : Number(e.target.value))}>
              <option value="">Fără capitol</option>
              {chapterChoices.map((c) => <option key={c.id} value={c.id}>{c.schoolClassName} · {c.title}</option>)}
            </select>
          </div>
        </CardContent>
      </Card>

      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:items-start lg:gap-4">
      <div className="space-y-4">
      {warned > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="xs" variant={onlyWarned ? 'default' : 'outline'} aria-pressed={onlyWarned}
                  onClick={() => setOnlyWarned(!onlyWarned)}>
            {onlyWarned ? `Arată toate (${drafts.length})` : `Doar cu avertismente (${warned})`}
          </Button>
        </div>
      )}
      {subjectGroups(drafts).map((group) => ({ ...group, shown: group.drafts.filter((d) => !onlyWarned || d.warnings.length > 0) }))
        .filter((group) => group.shown.length > 0).map((group) => (
        <section key={group.drafts[0].key} className="space-y-3">
          {group.title && (
            <h2 className="text-lg font-semibold">
              {group.title}
              <span className="ml-2 text-sm font-normal text-muted-foreground">
                · {roCount(group.drafts.filter((d) => d.include).length, 'exercițiu', 'exerciții')}
              </span>
            </h2>
          )}
          <ol className="space-y-3">
            {group.shown.map((d) => (
              <li key={d.key} onFocusCapture={() => setPageShown(d.page)} onClickCapture={() => setPageShown(d.page)}>
                <DraftCard draft={d} place={places.get(d.key) ?? null} enChapters={enChapters}
                           onChange={(change) => update(d.key, change)}
                           pageUrl={pageUrl}
                           barem={baremOn ? { photos: baremPhotos, onPhotos: setBaremPhotos } : null} />
              </li>
            ))}
          </ol>
        </section>
      ))}
      </div>
      {pageUrl && (
        // Wide screens: the page of the question last clicked or typed in stays in view while the list scrolls.
        <aside data-testid="ai-page-panel" aria-label="Pagina exercițiului" className="hidden lg:block lg:sticky lg:top-4">
          <div className="space-y-2">
            {ai.pageCount > 1 && (
              <div className="flex flex-wrap gap-1" role="group" aria-label="Paginile">
                {Array.from({ length: ai.pageCount }, (_, i) => i + 1).map((page) => (
                  <Button key={page} type="button" size="xs" variant={page === pageShown ? 'default' : 'outline'}
                          aria-pressed={page === pageShown} onClick={() => setPageShown(page)}>
                    {page}
                  </Button>
                ))}
              </div>
            )}
            <PhotoPages key={pageShown} stacked urls={[pageUrl(pageShown)]} alt={() => `Pagina ${pageShown} din manual`} />
          </div>
        </aside>
      )}
      </div>

      {problems.length > 0 && (
        <ul className="list-disc space-y-1 pl-5 text-sm text-warning-foreground" data-testid="ai-problems">
          {problems.map((p) => <li key={p}>{p}</li>)}
        </ul>
      )}
      <div className="space-y-2 rounded-lg border p-3" data-testid="ai-homework">
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" checked={assigning} disabled={!canAssign} onChange={(e) => setAssign(e.target.checked)} />
          Dă-l și ca temă{homeworkClass ? ` clasei ${homeworkClass.name}` : ''}
        </label>
        {homeworkClass === null ? (
          <p className="text-xs text-muted-foreground">Alege clasa testului (sus) ca să-l poți da direct ca temă.</p>
        ) : unanswered > 0 ? (
          <p className="text-xs text-muted-foreground">
            {roCount(unanswered, 'grilă fără răspuns', 'grile fără răspuns')}: marchează varianta corectă ca să-l dai
            direct ca temă, sau creează testul și pune baremul din poze.
          </p>
        ) : null}
        {assigning && (
          <div className="flex flex-col gap-1 sm:w-64">
            <Label htmlFor="ai-due">Termen</Label>
            <Input id="ai-due" type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} />
          </div>
        )}
      </div>

      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => void create()}
                disabled={busy || kept === 0 || problems.length > 0 || title.trim() === '' || (assigning && due === '')}>
          {busy ? 'Se creează...'
            : `${assigning ? 'Creează și dă ca temă' : 'Creează testul'} (${roCount(kept, 'întrebare', 'întrebări')})`}
        </Button>
        <Button variant="outline" onClick={() => { forgetReview(ai.id); onDiscard() }} disabled={busy}>Renunță</Button>
      </div>
    </div>
  )
}

/** The questions in runs of the same subject (the section's first line), as they follow on the paper. */
function subjectGroups(drafts: DraftItem[]): { title: string; drafts: DraftItem[] }[] {
  const groups: { title: string; drafts: DraftItem[] }[] = []
  for (const d of drafts) {
    const title = d.section.split('\n')[0].trim()
    const last = groups[groups.length - 1]
    if (last && last.title === title) last.drafts.push(d)
    else groups.push({ title, drafts: [d] })
  }
  return groups
}

/** What the read view cannot show sensibly: the form opens by itself for these. */
const needsForm = (d: DraftItem) => d.statement.trim() === ''
  || (d.type === 'SINGLE_CHOICE' && d.options.filter((o) => o.trim() !== '').length < 2)
  || (d.type === 'OPEN' && d.parts.some((p) => p.statement.trim() === ''))

/** The AI's reason for a proposed chapter, shown under the choice while the proposal is still the one chosen. */
function ProposalReason({ reason, shown }: { reason: string | null; shown: boolean }) {
  if (!reason || !shown) return null
  return <p className="text-xs text-muted-foreground">Propus de AI: {reason}</p>
}

function DraftCard({ draft: d, place, enChapters, onChange, pageUrl, barem = null }: {
  draft: DraftItem
  /** "SUBIECTUL II · Exercițiul 3": where it sits on the paper and in the test; null when left out. */
  place: string | null
  enChapters: EnChapterSummary[]
  onChange: (change: Partial<DraftItem>) => void
  /** The page photos, while they are kept (null once gone: then there is nothing to cut from). */
  pageUrl: ((page: number) => string) | null
  /** "Barem din poză (AI)": the barem pages shared by the review; null when the server does not read barems. */
  barem?: { photos: File[]; onPhotos: (photos: File[]) => void } | null
}) {
  const [editingFigure, setEditingFigure] = useState(false)
  const [showingPage, setShowingPage] = useState(false)
  // Read first: the form is there for the few questions the AI got wrong.
  const [editing, setEditing] = useState(() => needsForm(d))
  const enChapter = d.enChapter === '' ? null : enChapters.find((c) => c.code === d.enChapter) ?? null
  // What the AI proposed, to keep showing its reason only while the teacher has not picked something else.
  const [proposed] = useState(() => ({ item: d.enChapter, parts: d.parts.map((p) => p.enChapter) }))
  const id = `ai-item-${d.key}`
  // A question turned into a grilă gets at least two (empty) variants to fill in.
  const setType = (type: QuizItemType) => onChange({
    type,
    options: type === 'SINGLE_CHOICE' ? [...d.options, '', ''].slice(0, Math.max(2, d.options.length)) : d.options,
    correct: null,
  })
  const setOption = (index: number, text: string) => onChange({ options: d.options.map((o, i) => (i === index ? text : o)) })
  const removeOption = (index: number) => onChange({
    options: d.options.filter((_, i) => i !== index),
    correct: d.correct === null || d.correct === index ? null : d.correct > index ? d.correct - 1 : d.correct,
  })

  return (
    <Card className={d.include ? undefined : 'opacity-60'} data-testid="ai-draft">
      <CardContent className="space-y-3 pt-4">
        {/* Which exercise of the paper this is, so it can be checked against the photo at a glance. */}
        <div className="flex flex-wrap items-center gap-3">
          {/* The subject is the group's heading above; here only the exercise's number in it. */}
          <h3 data-testid="ai-draft-place" className="mr-auto text-base font-semibold">
            {place ? place.split(' · ').pop() : 'Nu intră în test'}
          </h3>
          <span className="text-xs text-muted-foreground">pagina {d.page}</span>
          {/* Narrow screens have no page beside the list: each question opens its own. */}
          {pageUrl && (
            <Button type="button" variant="ghost" size="xs" className="lg:hidden" aria-expanded={showingPage}
                    onClick={() => setShowingPage(!showingPage)}>
              {showingPage ? 'Ascunde pagina' : `Vezi pagina ${d.page}`}
            </Button>
          )}
          <label className="flex items-center gap-2 text-sm font-medium">
            <input type="checkbox" checked={d.include} onChange={(e) => onChange({ include: e.target.checked })} />
            Îl includ
          </label>
          {d.include && (
            <Button type="button" variant={editing ? 'default' : 'outline'} size="xs" onClick={() => setEditing(!editing)}
                    disabled={editing && needsForm(d)}>
              {editing ? 'Gata' : 'Editează'}
            </Button>
          )}
        </div>

        {showingPage && pageUrl && (
          <div className="lg:hidden">
            <PhotoPages stacked urls={[pageUrl(d.page)]} alt={() => `Pagina ${d.page} din manual`} />
          </div>
        )}
        {d.include && (
          <>
            {d.warnings.length > 0 && (
              <ul className="space-y-1 text-sm text-warning-foreground">
                {d.warnings.map((w) => <li key={w}>⚠ {w}</li>)}
              </ul>
            )}
            {!editing && (
              <div className="space-y-3">
                <MathContent className="text-sm">{d.statement}</MathContent>
                {d.type === 'SINGLE_CHOICE' && (
                  <div className="space-y-1">
                    <p className="text-xs text-muted-foreground">
                      Apasă pe varianta corectă (sau las-o: o pune baremul după ce creezi testul).
                    </p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {d.options.map((option, i) => option.trim() !== '' && (
                        <button key={i} type="button" aria-pressed={d.correct === i}
                                aria-label={`Varianta ${optionLetter(i)}) e corectă`}
                                onClick={() => onChange({ correct: d.correct === i ? null : i })}
                                className={`flex min-h-11 items-center gap-2 rounded-md border px-3 py-2 text-left text-sm ${
                                  d.correct === i
                                    ? 'border-success bg-success/10 font-medium'
                                    : 'hover:bg-muted/60'}`}>
                          <span className="font-semibold">{optionLetter(i)})</span>
                          <MathContent inline>{option}</MathContent>
                          {d.correct === i && <span className="ml-auto text-success-foreground">✓</span>}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {d.type === 'OPEN' && d.parts.length > 0 && (
                  <ol className="space-y-1 text-sm" data-testid="ai-parts">
                    {d.parts.map((part, i) => (
                      <li key={i} className="flex gap-2">
                        <span className="font-semibold">{String.fromCharCode(97 + i)})</span>
                        <MathContent className="flex-1">{part.statement}</MathContent>
                        <span className="shrink-0 text-muted-foreground">{part.points} p</span>
                      </li>
                    ))}
                  </ol>
                )}
                <p className="text-xs text-muted-foreground">
                  {d.type === 'SINGLE_CHOICE' ? 'Grilă' : 'Rezolvare completă'} · {draftPoints(d)} p
                  {enChapter && <> · Capitol EN {enChapter.code} {enChapter.title}</>}
                  {(d.solution.trim() !== '' || d.parts.some((p) => p.solution.trim() !== '')) && <> · are barem</>}
                </p>
              </div>
            )}
            {editing && (<>
            <div className="flex flex-wrap items-center gap-3">
              <select aria-label="Tipul" className={selectClass} value={d.type}
                      onChange={(e) => setType(e.target.value as QuizItemType)}>
                <option value="SINGLE_CHOICE">Grilă</option>
                <option value="OPEN">Rezolvare completă</option>
              </select>
              <label className="flex items-center gap-2 text-sm">
                Puncte
                <Input type="number" min={0} max={100} className="w-20" value={draftPoints(d)}
                       disabled={d.parts.length > 0}
                       onChange={(e) => onChange({ points: e.target.value === '' ? 0 : Number(e.target.value) })} />
              </label>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor={`${id}-section`}>Secțiunea</Label>
              {/* Two lines: the heading, then its instruction ("Încercuiește litera…"), as the quiz builder shows them. */}
              <Textarea id={`${id}-section`} rows={2} value={d.section} maxLength={300} placeholder="ex. SUBIECTUL I"
                        onChange={(e) => onChange({ section: e.target.value })} />
            </div>
            {enChapters.length > 0 && (
              <div className="flex flex-col gap-1">
                <Label htmlFor={`${id}-en`}>Capitol EN (unde ajunge elevul dacă greșește)</Label>
                <EnChapterSelect id={`${id}-en`} by="code" value={d.enChapter} chapters={enChapters}
                                 onChange={(code) => onChange({ enChapter: code })} />
                <ProposalReason reason={d.enChapterReason} shown={d.enChapter !== '' && d.enChapter === proposed.item} />
              </div>
            )}
            <div className="flex flex-col gap-2">
              <Label htmlFor={`${id}-statement`}>Enunțul</Label>
              <Textarea id={`${id}-statement`} rows={3} value={d.statement} onChange={(e) => onChange({ statement: e.target.value })} />
              <MathContent className="rounded-md bg-muted/40 p-2 text-sm">{d.statement}</MathContent>
            </div>
            {d.type === 'SINGLE_CHOICE' && (
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">Variante — bifează răspunsul corect</legend>
                {d.options.map((option, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <input type="radio" name={`${id}-correct`} checked={d.correct === i} aria-label={`Varianta ${optionLetter(i)}) e corectă`}
                           onChange={() => onChange({ correct: i })} />
                    <span aria-hidden="true" className="w-4 shrink-0 text-sm font-semibold">{optionLetter(i)})</span>
                    <Input value={option} aria-label={`Varianta ${optionLetter(i)})`} onChange={(e) => setOption(i, e.target.value)} />
                    <MathContent inline className="min-w-16 text-sm">{option}</MathContent>
                    <Button type="button" variant="ghost" size="xs" onClick={() => removeOption(i)}
                            disabled={d.options.length <= 2} aria-label={`Șterge varianta ${optionLetter(i)})`}>✕</Button>
                  </div>
                ))}
                <Button type="button" variant="outline" size="xs" onClick={() => onChange({ options: [...d.options, ''] })}
                        disabled={d.options.length >= 6}>Adaugă variantă</Button>
              </fieldset>
            )}
            {d.type === 'OPEN' && d.parts.length > 0 && (
              <fieldset className="space-y-2" data-testid="ai-parts">
                <legend className="text-sm font-medium">Cerințe (fiecare se notează separat)</legend>
                {d.parts.map((part, i) => {
                  const letter = String.fromCharCode(97 + i)
                  const setPart = (change: Partial<DraftPart>) =>
                    onChange({ parts: d.parts.map((p, j) => (j === i ? { ...p, ...change } : p)) })
                  return (
                    <div key={i} className="space-y-1">
                      <div className="flex items-start gap-2">
                        <span className="mt-2 w-5 shrink-0 text-sm font-semibold">{letter})</span>
                        <Textarea rows={2} value={part.statement} aria-label={`Cerința ${letter})`}
                                  onChange={(e) => setPart({ statement: e.target.value })} />
                        <Input type="number" min={0} max={100} className="w-16 shrink-0" value={part.points}
                               aria-label={`Puncte cerința ${letter})`}
                               onChange={(e) => setPart({ points: e.target.value === '' ? 0 : Number(e.target.value) })} />
                        <span className="mt-2 text-sm text-muted-foreground">p</span>
                      </div>
                      <MathContent className="ml-7 rounded-md bg-muted/40 p-2 text-sm">{part.statement}</MathContent>
                      <div className="ml-7 space-y-1">
                        <Textarea rows={2} value={part.solution} aria-label={`Barem cerința ${letter})`}
                                  placeholder={`Barem ${letter}) (opțional)`}
                                  onChange={(e) => setPart({ solution: e.target.value })} />
                        {part.solution.trim() !== '' && (
                          <MathContent className="whitespace-pre-line rounded-md bg-muted/40 p-2 text-sm">{part.solution}</MathContent>
                        )}
                      </div>
                      {enChapters.length > 0 && (
                        <div className="ml-7 space-y-1">
                          <EnChapterSelect id={`${id}-part-${i}-en`} label={`Capitol EN cerința ${letter})`} by="code"
                                           value={part.enChapter} chapters={enChapters}
                                           onChange={(code) => setPart({ enChapter: code })} />
                          <ProposalReason reason={part.enChapterReason}
                                          shown={part.enChapter !== '' && part.enChapter === proposed.parts[i]} />
                        </div>
                      )}
                    </div>
                  )
                })}
              </fieldset>
            )}
            {d.type === 'OPEN' && barem && d.statement.trim() !== '' && (
              <QuestionBaremReader question={toBaremQuestion(d)} photos={barem.photos} onPhotos={barem.onPhotos}
                                   onRead={(read) => onChange(withQuestionBarem(d, read))} />
            )}
            <div className="flex flex-col gap-2">
              <Label htmlFor={`${id}-solution`}>Barem / rezolvare (opțional)</Label>
              <Textarea id={`${id}-solution`} rows={2} value={d.solution} onChange={(e) => onChange({ solution: e.target.value })} />
            </div>
            </>)}
            {d.figure && pageUrl ? (
              <div className="space-y-2" data-testid="ai-figure">
                <p className="text-sm font-medium">Desenul (decupat automat din pagina {d.figure.page})</p>
                {editingFigure ? (
                  <FigureCropEditor src={pageUrl(d.figure.page)} box={boxToPhoto(d.figure.box)}
                                    alt={`Pagina ${d.figure.page} din manual`}
                                    onDone={(box) => { onChange({ figure: { page: d.figure!.page, box: photoToBox(box) } }); setEditingFigure(false) }}
                                    onCancel={() => setEditingFigure(false)} />
                ) : (
                  <>
                    <PhotoCrop src={pageUrl(d.figure.page)} box={boxToPhoto(d.figure.box)} alt={`Desenul întrebării ${d.key + 1}`}
                               className="mx-auto block max-h-72" />
                    <div className="flex flex-wrap gap-2">
                      <Button type="button" variant="outline" size="xs" onClick={() => setEditingFigure(true)}>
                        Ajustează decupajul
                      </Button>
                      <Button type="button" variant="ghost" size="xs" onClick={() => onChange({ figure: null })}>
                        Scoate desenul
                      </Button>
                    </div>
                  </>
                )}
              </div>
            ) : (editing || d.imageRequired) && (
              // Read view: only for a question that has one (so it can be unticked); the form always offers it.
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={d.imageRequired} onChange={(e) => onChange({ imageRequired: e.target.checked })} />
                Are desen (îl adaugi ca imagine după ce creezi testul)
              </label>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}
