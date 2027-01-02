import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { PhotoInk } from '@/components/PhotoInk'
import { Button } from '@/components/ui/button'
import { PhotoViewer } from '@/components/PhotoViewer'
import { errorMessage } from '@/lib/errors'
import { addStroke, clearPage, undo, type InkPage, type Stroke } from '@/lib/ink'
import { PHOTO_INK_COLORS, pageOf, sameStrokes } from '@/lib/photoInk'
import { useAutosave, type SaveStatus } from '@/lib/useAutosave'
import { cn } from '@/lib/utils'

/** How long after the last line it is saved: the teacher usually draws several in a row. */
const SAVE_AFTER_MS = 1000

/** „Scrie pe poză”: saving what the teacher writes on page `index` (0-based), and telling the paper how it stands. */
export interface PhotoWriting {
  save: (index: number, strokes: Stroke[]) => Promise<void>
  registerFlush: (index: number, flush: (() => Promise<boolean>) | null) => void
  onStatus: (index: number, status: SaveStatus) => void
}

/**
 * S2: the pages of a photographed solution, in the order they were taken; a click opens them large in the viewer on
 * the same page (turn, zoom, page to page). `stacked` (the teacher grading) puts each page in a box beside the points
 * with its own controls - turn a sideways photo (⟳), real size to read small writing (100%), a new tab - so the
 * handwriting can be read while the points are given, without opening a window that covers the form. Otherwise the
 * pages sit side by side as thumbnails. What the teacher wrote on a page (`ink`) is drawn on top of it everywhere; with
 * `writing`, the stacked pages can be written on.
 */
export function PhotoPages({
  urls,
  alt,
  stacked = false,
  ink,
  writing,
}: {
  urls: string[]
  /** The alt text of page `page` (1-based), e.g. "Rezolvarea lui Ana, pagina 2". */
  alt: (page: number) => string
  stacked?: boolean
  /** The teacher's lines on each page, in the pages' order. */
  ink?: Stroke[][]
  writing?: PhotoWriting
}) {
  const [viewing, setViewing] = useState<number | null>(null)
  if (urls.length === 0) return null
  return (
    <>
      <div data-testid="photo-pages" className={cn('flex gap-3', stacked ? 'flex-col' : 'flex-wrap')}>
        {urls.map((url, index) =>
          stacked ? (
            <StackedPage key={url} url={url} label={alt(index + 1)} ink={ink?.[index]} index={index} writing={writing}
              onOpen={() => setViewing(index)} />
          ) : (
            <button
              key={url}
              type="button"
              onClick={() => setViewing(index)}
              className="block w-fit cursor-zoom-in rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              aria-label={`${alt(index + 1)} — deschide mare`}
            >
              <PhotoInk
                src={url}
                alt={alt(index + 1)}
                strokes={ink?.[index] ?? NO_STROKES}
                // A fixed box, not max-h: an <img> is a few pixels tall until its photo arrives, and a photo that lands
                // late would push everything below it down under the user's click.
                className="h-64 w-48 rounded-lg border bg-background object-contain"
              />
            </button>
          ),
        )}
      </div>
      <PhotoViewer urls={urls} alt={alt} ink={ink} index={viewing} onIndexChange={setViewing} onClose={() => setViewing(null)} />
    </>
  )
}

const NO_STROKES: Stroke[] = []

/** The size of an element, kept up to date; null until it is known (and always in a browser without ResizeObserver). */
function useBoxSize(ref: React.RefObject<HTMLElement | null>) {
  const [size, setSize] = useState<{ width: number; height: number } | null>(null)
  useEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => setSize({ width: el.clientWidth, height: el.clientHeight }))
    observer.observe(el)
    return () => observer.disconnect()
  }, [ref])
  return size
}

function StackedPage({ url, label, ink = NO_STROKES, index, writing, onOpen }: {
  url: string
  label: string
  ink?: Stroke[]
  index: number
  writing?: PhotoWriting
  onOpen: () => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const size = useBoxSize(box)
  const [turn, setTurn] = useState(0)
  const [actual, setActual] = useState(false)
  const sideways = turn % 180 !== 0
  const [penOn, setPenOn] = useState(false)
  const [color, setColor] = useState<string>(PHOTO_INK_COLORS[0].value)
  const [page, setPage] = useState<InkPage>(() => pageOf(ink))
  const { setValue, flush, status, error } = useAutosave<Stroke[]>(ink, async (strokes) => writing?.save(index, strokes),
    { equals: sameStrokes, isReady: () => true })

  function change(next: InkPage) {
    setPage(next)
    setValue(next.strokes)
  }
  // Saved a moment after the last line, and whatever is left when the page goes away.
  useEffect(() => {
    const timer = window.setTimeout(() => void flush(), SAVE_AFTER_MS)
    return () => window.clearTimeout(timer)
  }, [page, flush])
  useEffect(() => () => void flush(), [flush])

  // The paper may pass new callbacks on every render; only the latest ones are called.
  const paper = useRef(writing)
  useLayoutEffect(() => {
    paper.current = writing
  })
  useEffect(() => {
    paper.current?.registerFlush(index, flush)
    return () => paper.current?.registerFlush(index, null)
  }, [index, flush])
  useEffect(() => {
    paper.current?.onStatus(index, status)
  }, [index, status])

  // A photo turned a quarter has its width along the box's height: swap the limits so it still fits the box.
  let fit: CSSProperties = { maxWidth: '100%', maxHeight: '100%' }
  if (size) {
    fit = sideways
      ? { maxWidth: size.height - 8, maxHeight: size.width - 8 }
      : { maxWidth: size.width - 8, maxHeight: size.height - 8 }
  }

  const photo = (
    <PhotoInk
      src={url}
      alt={label}
      strokes={page.strokes}
      editable={penOn}
      color={color}
      turn={turn}
      onAdd={(stroke) => change(addStroke(page, stroke))}
      style={actual ? undefined : fit}
      className={cn('object-contain transition-transform', actual && 'max-w-none')}
    />
  )

  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-1">
        <Button type="button" size="sm" variant="outline" onClick={() => setTurn((t) => (t + 90) % 360)} aria-label="Rotește poza 90°">
          ⟳ 90°
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={() => setActual((v) => !v)} aria-pressed={actual}>
          {actual ? 'Potrivește' : '100%'}
        </Button>
        <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center px-2 text-sm underline touch:h-11">Tab nou</a>
        {writing && (
          <Button type="button" size="sm" variant={penOn ? 'default' : 'outline'} aria-pressed={penOn} onClick={() => setPenOn((on) => !on)}>
            {penOn ? 'Gata' : 'Scrie pe poză'}
          </Button>
        )}
        {penOn && (
          <>
            {PHOTO_INK_COLORS.map((c) => (
              <Button key={c.value} type="button" size="sm" variant={color === c.value ? 'secondary' : 'outline'}
                aria-pressed={color === c.value} onClick={() => setColor(c.value)}>
                <span aria-hidden="true" className="size-3 rounded-full" style={{ background: c.value }} />
                {c.label}
              </Button>
            ))}
            <Button type="button" size="sm" variant="outline" disabled={page.past.length === 0} onClick={() => change(undo(page))}>Înapoi</Button>
            <Button type="button" size="sm" variant="outline" disabled={page.strokes.length === 0} onClick={() => change(clearPage(page))}>Șterge tot</Button>
          </>
        )}
        {writing && (
          <span role="status" data-testid="ink-status" className="px-1 text-sm">
            {status === 'saving' && <span className="text-muted-foreground">Se salvează…</span>}
            {status === 'saved' && <span className="text-success-foreground">Salvat ✓</span>}
            {status === 'error' && (
              <span className="text-destructive">
                Nesalvat: {errorMessage(error)}{' '}
                <Button type="button" size="xs" variant="outline" onClick={() => void flush()}>Reîncearcă</Button>
              </span>
            )}
          </span>
        )}
      </div>
      <div
        ref={box}
        className={cn('h-[min(70vh,44rem)] overflow-auto rounded-lg border bg-background', !actual && 'flex items-center justify-center')}
      >
        {penOn ? photo : (
          <button
            type="button"
            onClick={onOpen}
            className="block cursor-zoom-in outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            aria-label={`${label} — deschide mare`}
          >
            {photo}
          </button>
        )}
      </div>
    </div>
  )
}
