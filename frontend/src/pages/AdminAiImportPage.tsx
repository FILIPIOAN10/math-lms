import { FileText } from 'lucide-react'
import { Page } from '@/components/Page'
import { useEffect, useMemo, useRef, useState, type ClipboardEvent } from 'react'
import { LoadFailed } from '@/components/LoadFailed'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { PageHeader } from '@/components/PageHeader'
import { useConfirm } from '@/components/useConfirm'
import {
  createAiImport,
  discardAiImport,
  type EnChapterSummary,
  retryAiImport,
  type AiImport,
  type ChapterOption,
  type SchoolClass,
} from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import {
  useAiImport, useAiImportSettings, useAiImports, useChapterOptions, useClasses, useEnChapters,
} from '@/lib/queries'
import { useAppQueryClient } from '@/lib/queryClient'
import { queryKeys } from '@/lib/queryKeys'
import { formatDate, roCount } from '@/lib/format'
import { shrinkImage, UPLOAD_SIDE } from '@/lib/image'
import { checkPhoto, PHOTO_PROBLEM_TEXT, type PhotoProblem } from '@/lib/photoCheck'
import { pdfPageImages, PdfTimeoutError } from '@/lib/pdfPages'
import { LoadingCards } from '@/components/LoadingCards'
import { selectClass } from '@/lib/formClasses'

import { Review } from '@/components/aiImport/ImportReview'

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

const crumbs = (last: string) => [{ label: 'Teste', to: '/admin/quizzes' }, { label: last }]

/**
 * Faza 3: a quiz from photographed textbook pages. Without an id: pick 1-5 pages and send them (plus the recent
 * imports). With one: wait while they are read, then review every question - fix the text, mark each grilă's right
 * answer (the AI never guesses it), drop what is not wanted - and make a DRAFT quiz.
 */
export function AdminAiImportPage() {
  const { importId: importIdParam } = useParams<{ importId?: string }>()
  const importId = importIdParam === undefined ? null : Number(importIdParam)
  const loads = [useClasses(), useChapterOptions(), useEnChapters()] as const
  const [classesQuery, chaptersQuery, enQuery] = loads
  const classes: SchoolClass[] = classesQuery.data ?? []
  const chapters: ChapterOption[] = chaptersQuery.data ?? []
  const enChapters: EnChapterSummary[] = enQuery.data ?? [] // only the EN chapter choice is missing without it
  // said once the try is over; „Reîncearcă” asks again for what failed
  const failed = loads.some((q) => q.isError && !q.isFetching)
  const retryLoads = () => loads.forEach((q) => { if (q.isError) void q.refetch() })

  return (
    <Page width="read">
      {failed && (
        <LoadFailed message="Clasele sau capitolele nu s-au încărcat." onRetry={retryLoads} />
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
  const settingsQuery = useAiImportSettings()
  const settings = settingsQuery.data ?? null
  const recentQuery = useAiImports()
  const recent: AiImport[] = recentQuery.data ?? []
  const recentFailed = recentQuery.isError && !recentQuery.isFetching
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

  // the limits that do not load say why where the upload errors go
  const shownError = error ?? (settingsQuery.error ? errorMessage(settingsQuery.error) : null)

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
                   data-testid="ai-camera" aria-label="Fă o poză" onChange={(e) => { add(e.target.files); e.target.value = '' }} />
            <input ref={gallery} type="file" accept="image/*,application/pdf,.pdf" multiple className="hidden"
                   data-testid="ai-gallery" aria-label="Alege poze sau PDF" onChange={(e) => { add(e.target.files); e.target.value = '' }} />
            {pages.length > 0 && (
              <ul className="flex flex-wrap gap-3" aria-label="Paginile alese">
                {pages.map((page, i) => (
                  <li key={`${i}-${page.name}`} className="space-y-1">
                    {isPdf(page) ? (
                      <div className="flex h-32 w-24 flex-col items-center justify-center gap-1 rounded-lg border bg-muted p-2 text-center">
                        <FileText aria-hidden="true" className="size-7 text-muted-foreground" />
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

          {shownError && <p role="alert" className="text-sm text-destructive">{shownError}</p>}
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
          onRetry={() => void recentQuery.refetch()}
        />
      )}
      {recent.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-medium">Citiri recente</h2>
          <ul className="divide-y rounded-lg border bg-card">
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
  const client = useAppQueryClient()
  // The first load at once, then one more every POLL_MS while the pages are still being read (lib/queries).
  const aiQuery = useAiImport(id, POLL_MS)
  const ai = aiQuery.data ?? null
  const [actionError, setError] = useState<string | null>(null)
  const error = actionError ?? (aiQuery.error ? errorMessage(aiQuery.error) : null)
  const [busy, setBusy] = useState(false)

  const waiting = ai === null || ai.status === 'QUEUED' || ai.status === 'RUNNING'

  async function retry() {
    setBusy(true)
    setError(null)
    try {
      // back to QUEUED: the cached reading changes, and the polling starts again from it
      client.setQueryData(queryKeys.aiImports.detail(id), await retryAiImport(id))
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
             className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-success/40 bg-success-soft p-3 text-sm">
          <p>Aceste pagini au mai fost citite: am refolosit citirea de atunci, fără cost AI.</p>
          {ai.pagesAvailable && (
            <Button size="sm" variant="outline" onClick={() => void retry()} disabled={busy}>Citește din nou cu AI</Button>
          )}
        </div>
      )}
      {ai?.status === 'DONE' && ai.quizId === null && ai.readWithoutAi && ai.reusedFrom == null && (
        <div data-testid="ai-text-layer"
             className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-success/40 bg-success-soft p-3 text-sm">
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
