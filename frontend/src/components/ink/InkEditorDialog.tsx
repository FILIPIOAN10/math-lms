import { Dialog as DialogPrimitive } from '@base-ui/react/dialog'
import { Eraser, Pencil, Plus, Redo2, Trash2, Undo2 } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { InkCanvas, type InkTool } from '@/components/ink/InkCanvas'
import { Button } from '@/components/ui/button'
import {
  INK_COLORS, INK_SIZES, addPage, clearPage, emptyDoc, nonEmptyPages, redo, undo, updateCurrent,
  type InkDoc, type InkPage,
} from '@/lib/ink'
import { deleteInkDraft, loadInkDraft, saveInkDraft } from '@/lib/inkDraft'
import { cn } from '@/lib/utils'

/**
 * „Scrie pe ecran” (6.2): a full-screen sheet with a grid, pen (3 sizes, 3 colours), eraser, undo/redo and up to
 * `maxPages` pages. „Gata” hands over the drawn pages (empty ones are dropped) to be uploaded like photos; the draft
 * stays on this device until then, so closing the editor or a refresh loses nothing.
 *
 * `statement` is the question being solved: beside the sheet on a wide screen, above it (and foldable) on a narrow one.
 */
export function InkEditorDialog({ open, draftKey, maxPages, initialDoc, statement, onDone, onClose }: {
  open: boolean
  draftKey: string
  maxPages: number
  initialDoc?: InkDoc
  statement?: ReactNode
  onDone: (pages: InkPage[]) => Promise<void>
  onClose: () => void
}) {
  const [doc, setDoc] = useState<InkDoc>(initialDoc ?? emptyDoc())
  const [tool, setTool] = useState<InkTool>('pen')
  const [color, setColor] = useState<string>(INK_COLORS[0].value)
  const [size, setSize] = useState<number>(INK_SIZES[0].value)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const loaded = useRef(false)

  useEffect(() => {
    if (!open || initialDoc) return
    loaded.current = false
    let alive = true
    loadInkDraft(draftKey).then((draft) => {
      if (!alive) return
      loaded.current = true
      if (draft && draft.pages.length > 0) setDoc({ ...draft, pages: draft.pages.slice(0, Math.max(1, maxPages)) })
    })
    return () => {
      alive = false
    }
  }, [open, draftKey, initialDoc, maxPages])

  // The draft follows the drawing, half a second after the last change.
  useEffect(() => {
    if (!open || (!loaded.current && !initialDoc)) return
    const timer = window.setTimeout(() => void saveInkDraft(draftKey, doc), 500)
    return () => window.clearTimeout(timer)
  }, [doc, open, draftKey, initialDoc])

  const page = doc.pages[doc.current]
  const drawn = nonEmptyPages(doc)

  async function done() {
    setBusy(true)
    setError(null)
    try {
      await onDone(drawn)
      await deleteInkDraft(draftKey)
      setDoc(emptyDoc())
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Desenul nu s-a trimis. Încearcă din nou.')
    } finally {
      setBusy(false)
    }
  }

  const change = (f: (p: InkPage) => InkPage) => setDoc((d) => updateCurrent(d, f))

  return (
    <DialogPrimitive.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className="dialog-backdrop fixed inset-0 z-40 bg-black/70" />
        <DialogPrimitive.Popup
          data-testid="ink-editor"
          className="dialog-popup fixed inset-0 z-50 flex flex-col bg-card text-card-foreground outline-none"
        >
          <div className="flex flex-wrap items-center gap-1 border-b px-2 py-2" role="toolbar" aria-label="Instrumente de scris">
            <DialogPrimitive.Title className="sr-only">Scrie pe ecran</DialogPrimitive.Title>
            <ToolButton label="Creion" active={tool === 'pen'} onClick={() => setTool('pen')}><Pencil /></ToolButton>
            <ToolButton label="Radieră" active={tool === 'eraser'} onClick={() => setTool('eraser')}><Eraser /></ToolButton>
            <span className="mx-1 h-8 w-px bg-border" aria-hidden="true" />
            {INK_COLORS.map((c) => (
              <ToolButton key={c.value} label={`Culoare: ${c.label}`} active={tool === 'pen' && color === c.value}
                onClick={() => { setTool('pen'); setColor(c.value) }}>
                <span className="block size-5 rounded-full" style={{ background: c.value }} />
              </ToolButton>
            ))}
            <span className="mx-1 h-8 w-px bg-border" aria-hidden="true" />
            {INK_SIZES.map((s) => (
              <ToolButton key={s.value} label={`Grosime: ${s.label}`} active={tool === 'pen' && size === s.value}
                onClick={() => { setTool('pen'); setSize(s.value) }}>
                <span className="block rounded-full bg-foreground" style={{ width: s.value + 4, height: s.value + 4 }} />
              </ToolButton>
            ))}
            <span className="mx-1 h-8 w-px bg-border" aria-hidden="true" />
            <ToolButton label="Anulează ultima linie" disabled={page.past.length === 0} onClick={() => change(undo)}><Undo2 /></ToolButton>
            <ToolButton label="Refă" disabled={page.future.length === 0} onClick={() => change(redo)}><Redo2 /></ToolButton>
            <ToolButton label="Golește pagina" disabled={page.strokes.length === 0} onClick={() => change(clearPage)}><Trash2 /></ToolButton>
          </div>

          <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
            {statement && (
              <section aria-label="Enunțul" data-testid="ink-statement"
                className="max-h-[38%] shrink-0 overflow-y-auto border-b p-3 lg:max-h-none lg:w-[min(26rem,38%)] lg:border-r lg:border-b-0 lg:p-4">
                <details open>
                  <summary className="cursor-pointer text-sm font-medium">Enunțul</summary>
                  <div className="mt-2 space-y-3">{statement}</div>
                </details>
              </section>
            )}
            <div className="min-h-0 min-w-0 flex-1 overflow-auto bg-muted p-2 sm:p-4">
              <InkCanvas page={page} tool={tool} color={color} size={size} onChange={(p) => change(() => p)} />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t px-3 py-2">
            <div className="flex items-center gap-1" role="group" aria-label="Pagini">
              {doc.pages.map((_, i) => (
                <Button key={i} size="sm" variant={i === doc.current ? 'default' : 'outline'}
                  aria-label={`Pagina ${i + 1}`} aria-current={i === doc.current ? 'page' : undefined}
                  onClick={() => setDoc((d) => ({ ...d, current: i }))}>
                  {i + 1}
                </Button>
              ))}
              {doc.pages.length < maxPages && (
                <Button size="sm" variant="outline" onClick={() => setDoc((d) => addPage(d, maxPages))}>
                  <Plus /> Pagină
                </Button>
              )}
            </div>
            <span className="text-sm text-muted-foreground">{doc.current + 1} / {doc.pages.length}</span>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <div className="ml-auto flex gap-2">
              <Button variant="outline" onClick={onClose} disabled={busy}>Închide</Button>
              <Button onClick={done} disabled={busy || drawn.length === 0} data-testid="ink-done">
                {busy ? 'Se trimite…' : 'Gata'}
              </Button>
            </div>
          </div>
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}

function ToolButton({ label, active = false, disabled = false, onClick, children }: {
  label: string
  active?: boolean
  disabled?: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'inline-flex size-11 items-center justify-center rounded-md border [&_svg]:size-5',
        active ? 'border-primary bg-primary/10' : 'border-transparent hover:bg-muted',
        disabled && 'opacity-40',
      )}
    >
      {children}
    </button>
  )
}
