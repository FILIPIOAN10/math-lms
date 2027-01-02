import { Camera, Image as ImageIcon } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { PhotoViewer } from '@/components/PhotoViewer'
import { Button, buttonVariants } from '@/components/ui/button'
import { MAX_PHOTOS, type AnswerPhotos, type PaperAttempt } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { roCount } from '@/lib/format'
import { checkPhoto, PHOTO_PROBLEM_TEXT, type PhotoProblem } from '@/lib/photoCheck'
import { cn } from '@/lib/utils'

interface Props {
  paper: PaperAttempt
  /** Where one page goes: the student's own upload, or the teacher's for them. */
  uploadPage: (file: File) => Promise<AnswerPhotos>
  /** Takes a page back out (the student's own sheet); without it the pages stay as they are. */
  removePage?: (photoId: number) => Promise<AnswerPhotos>
  choose: (itemId: number, optionId: number) => Promise<unknown>
  submit: () => Promise<unknown>
  photoUrl: (photoId: number) => string
  onSubmitted: () => void
}

/** A button that opens the camera or the gallery; the input inside keeps the whole button clickable and focusable. */
function PagePicker({ testId, camera = false, primary = false, disabled, onPick, children }: {
  testId: string
  camera?: boolean
  primary?: boolean
  disabled: boolean
  onPick: (files: File[]) => void
  children: ReactNode
}) {
  return (
    <label className={cn(buttonVariants({ variant: primary ? 'default' : 'outline' }),
      'cursor-pointer has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50', disabled && 'pointer-events-none opacity-50')}>
      <input type="file" accept="image/*" capture={camera ? 'environment' : undefined} multiple className="sr-only"
        disabled={disabled} data-testid={testId}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? [])
          e.target.value = '' // the same file can be picked again after an error
          onPick(files)
        }} />
      {children}
    </label>
  )
}

/**
 * 7.3: one paper sheet brought into the app — the pages photographed in order (they go to the test's first open
 * question), the grile ticked with the letters printed on the student's variant, then handed in for grading.
 * Shared by the student's QR page and the teacher's „Scanez lucrările clasei”.
 */
export function PaperSheetForm({ paper, uploadPage, removePage, choose, submit, photoUrl, onSubmitted }: Props) {
  const [photos, setPhotos] = useState<number[]>(paper.photoIds)
  const [picked, setPicked] = useState<Record<number, number | null>>(
    () => Object.fromEntries(paper.choices.map((c) => [c.itemId, c.selectedOptionId])))
  const [busy, setBusy] = useState(false)
  // letters still on their way to the server; handing in before they land would lose them
  const [saving, setSaving] = useState(0)
  const [error, setError] = useState<string | null>(null)
  // said where it happened: under the photos, or beside the question whose letter was not saved (often off the screen's end)
  const [photoError, setPhotoError] = useState<string | null>(null)
  const [choiceError, setChoiceError] = useState<{ itemId: number; text: string } | null>(null)
  const [viewing, setViewing] = useState<number | null>(null)
  const [removing, setRemoving] = useState<number | null>(null)
  const [asking, setAsking] = useState(false)
  // photos that look unreadable: held back until the person sends them anyway or drops them
  const [doubtful, setDoubtful] = useState<{ file: File; problem: PhotoProblem }[]>([])
  const open = paper.status === 'IN_PROGRESS'

  async function addPages(files: File[], checked = false) {
    if (files.length === 0) return
    setBusy(true)
    setPhotoError(null)
    try {
      for (const file of files) {
        const problem = checked ? null : await checkPhoto(file)
        if (problem) {
          setDoubtful((current) => [...current, { file, problem }])
          continue
        }
        const result = await uploadPage(file)
        setPhotos(result.photoIds)
      }
    } catch (e) {
      setPhotoError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  async function takeOut(photoId: number) {
    setRemoving(null)
    if (!removePage) return
    setBusy(true)
    setPhotoError(null)
    try {
      setPhotos((await removePage(photoId)).photoIds)
    } catch (e) {
      setPhotoError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  async function pick(itemId: number, optionId: number) {
    setChoiceError(null)
    const before = picked[itemId] ?? null
    setPicked((p) => ({ ...p, [itemId]: optionId }))
    setSaving((n) => n + 1)
    try {
      await choose(itemId, optionId)
    } catch (e) {
      // back to the previous letter, unless another one was ticked meanwhile
      setPicked((p) => (p[itemId] === optionId ? { ...p, [itemId]: before } : p))
      setChoiceError({ itemId, text: errorMessage(e) })
    } finally {
      setSaving((n) => n - 1)
    }
  }

  const unticked = paper.choices.filter((c) => (picked[c.itemId] ?? null) === null)

  async function handIn(sure = false) {
    if (busy || saving > 0) return
    // It cannot be taken back: a sheet with letters left out, or with a photo held back, asks first.
    if (!sure && (unticked.length > 0 || doubtful.length > 0)) {
      setAsking(true)
      return
    }
    setAsking(false)
    setBusy(true)
    setError(null)
    try {
      await submit()
      onSubmitted()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  if (!open) {
    return <p className="rounded-lg border bg-card p-4 text-sm" data-testid="paper-done">
        {paper.status === 'GRADED' ? 'Lucrarea a fost trimisă și corectată.' : 'Lucrarea a fost trimisă. Profesorul o corectează.'}
      </p>
  }

  return (
    <div className="space-y-6">
      {paper.photoItemId !== null && (
        <section className="space-y-2">
          <h2 className="font-semibold">1. Fotografiază fiecare pagină, în ordine</h2>
          {photos.length < MAX_PHOTOS ? (
            <div className="flex flex-wrap gap-2">
              <PagePicker testId="paper-photo-input" camera primary={photos.length === 0} disabled={busy}
                          onPick={(files) => void addPages(files)}>
                <Camera aria-hidden="true" />Fă o poză
              </PagePicker>
              <PagePicker testId="paper-gallery-input" disabled={busy} onPick={(files) => void addPages(files)}>
                <ImageIcon aria-hidden="true" />Alege din galerie
              </PagePicker>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Ai {MAX_PHOTOS} pagini, cât se poate trimite.</p>
          )}
          {photoError && <p role="alert" className="text-sm text-destructive">{photoError}</p>}
          {doubtful.map(({ file, problem }, i) => (
            <div key={`${i}-${file.name}`} role="alert" data-testid="paper-photo-problem"
                 className="space-y-2 rounded-lg border border-warning/40 bg-warning-soft p-3 text-sm">
              <p>Poza nu a fost trimisă. {PHOTO_PROBLEM_TEXT[problem]}</p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="outline" disabled={busy}
                        onClick={() => {
                          setDoubtful((current) => current.filter((d) => d.file !== file))
                          void addPages([file], true)
                        }}>Trimite-o oricum</Button>
                <Button type="button" size="sm" variant="ghost"
                        onClick={() => setDoubtful((current) => current.filter((d) => d.file !== file))}>Renunț la ea</Button>
              </div>
            </div>
          ))}
          <p className="text-sm text-muted-foreground" data-testid="paper-pages">
            {photos.length === 0 ? 'Nicio pagină încă.' : photos.length === 1 ? 'O pagină încărcată.' : `${photos.length} pagini încărcate.`}
          </p>
          {photos.length > 0 && (
            <ul className="flex flex-wrap gap-3" aria-label="Paginile încărcate">
              {photos.map((id, i) => (
                <li key={id} className="flex flex-col items-start gap-1">
                  <button type="button" onClick={() => setViewing(i)}
                    className="cursor-zoom-in rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
                    <img src={photoUrl(id)} alt={`Pagina ${i + 1}`} className="h-32 w-auto rounded-lg border bg-background object-contain" />
                  </button>
                  {removePage && (
                    <Button type="button" size="xs" variant="ghost" disabled={busy} onClick={() => setRemoving(id)}
                            aria-label={`Șterge pagina ${i + 1}`}>Șterge</Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {paper.choices.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-semibold">{paper.photoItemId !== null ? '2. ' : ''}Bifează literele de la grile, ca pe foaie</h2>
          <ul className="space-y-2">
            {paper.choices.map((choice) => (
              <li key={choice.itemId} className="flex flex-wrap items-center gap-3 text-sm" data-testid="paper-choice">
                <span className="w-8 font-semibold">{choice.number}.</span>
                <div className="flex flex-wrap gap-1 touch:gap-2" role="radiogroup" aria-label={`Întrebarea ${choice.number}`}>
                  {choice.options.map((o) => (
                    <button key={o.id} type="button" role="radio" aria-checked={picked[choice.itemId] === o.id}
                      onClick={() => void pick(choice.itemId, o.id)}
                      className={cn('size-10 touch:size-11 rounded-lg border font-semibold',
                        picked[choice.itemId] === o.id ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted')}>
                      {o.letter}
                    </button>
                  ))}
                </div>
                {choiceError?.itemId === choice.itemId && (
                  <p role="alert" className="w-full text-destructive">Litera nu s-a salvat. {choiceError.text}</p>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button data-testid="paper-hand-in" onClick={() => void handIn()} disabled={busy || saving > 0 || (paper.photoItemId !== null && photos.length === 0)}>
        {saving > 0 ? 'Se salvează…' : 'Trimite lucrarea'}
      </Button>

      <PhotoViewer urls={photos.map(photoUrl)} alt={(page) => `Pagina ${page}`} index={viewing}
                   onIndexChange={setViewing} onClose={() => setViewing(null)} />
      <ConfirmDialog open={removing !== null} title={`Ștergi pagina ${photos.indexOf(removing ?? -1) + 1}?`}
                     confirmLabel="Șterge" destructive
                     onConfirm={() => removing !== null && void takeOut(removing)} onCancel={() => setRemoving(null)}>
        Poza dispare de pe lucrare. Poți face alta în loc; ajunge la sfârșit.
      </ConfirmDialog>
      <ConfirmDialog open={asking} title="Trimiți lucrarea așa?" confirmLabel="Trimite oricum" cancelLabel="Înapoi la foaie"
                     quietConfirm onConfirm={() => void handIn(true)} onCancel={() => setAsking(false)}>
        <div className="space-y-2" data-testid="paper-missing">
          {unticked.length > 0 && (
            <p>
              {roCount(unticked.length, 'grilă', 'grile')} fără literă: {unticked.map((c) => c.number).join(', ')}. Verifică
              dacă sunt goale și pe foaie.
            </p>
          )}
          {doubtful.length > 0 && (
            <p>{doubtful.length === 1 ? 'O poză neclară n-a fost trimisă.' : `${roCount(doubtful.length, 'poză neclară', 'poze neclare')} n-au fost trimise.`}</p>
          )}
          <p>După trimitere nu mai poți schimba nimic.</p>
        </div>
      </ConfirmDialog>
    </div>
  )
}
