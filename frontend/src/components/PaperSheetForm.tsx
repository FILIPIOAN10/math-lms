import { Camera } from 'lucide-react'
import { useState } from 'react'
import { Button, buttonVariants } from '@/components/ui/button'
import { type AnswerPhotos, type PaperAttempt } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { checkPhoto, PHOTO_PROBLEM_TEXT, type PhotoProblem } from '@/lib/photoCheck'
import { cn } from '@/lib/utils'

interface Props {
  paper: PaperAttempt
  /** Where one page goes: the student's own upload, or the teacher's for them. */
  uploadPage: (file: File) => Promise<AnswerPhotos>
  choose: (itemId: number, optionId: number) => Promise<unknown>
  submit: () => Promise<unknown>
  photoUrl: (photoId: number) => string
  onSubmitted: () => void
}

/**
 * 7.3: one paper sheet brought into the app — the pages photographed in order (they go to the test's first open
 * question), the grile ticked with the letters printed on the student's variant, then handed in for grading.
 * Shared by the student's QR page and the teacher's „Scanez lucrările clasei”.
 */
export function PaperSheetForm({ paper, uploadPage, choose, submit, photoUrl, onSubmitted }: Props) {
  const [photos, setPhotos] = useState<number[]>(paper.photoIds)
  const [picked, setPicked] = useState<Record<number, number | null>>(
    () => Object.fromEntries(paper.choices.map((c) => [c.itemId, c.selectedOptionId])))
  const [busy, setBusy] = useState(false)
  // letters still on their way to the server; handing in before they land would lose them
  const [saving, setSaving] = useState(0)
  const [error, setError] = useState<string | null>(null)
  // photos that look unreadable: held back until the person sends them anyway or drops them
  const [doubtful, setDoubtful] = useState<{ file: File; problem: PhotoProblem }[]>([])
  const open = paper.status === 'IN_PROGRESS'

  async function addPages(files: FileList | File[] | null, checked = false) {
    if (!files) return
    setBusy(true)
    setError(null)
    try {
      for (const file of Array.from(files)) {
        const problem = checked ? null : await checkPhoto(file)
        if (problem) {
          setDoubtful((current) => [...current, { file, problem }])
          continue
        }
        const result = await uploadPage(file)
        setPhotos(result.photoIds)
      }
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  async function pick(itemId: number, optionId: number) {
    setError(null)
    const before = picked[itemId] ?? null
    setPicked((p) => ({ ...p, [itemId]: optionId }))
    setSaving((n) => n + 1)
    try {
      await choose(itemId, optionId)
    } catch (e) {
      // back to the previous letter, unless another one was ticked meanwhile
      setPicked((p) => (p[itemId] === optionId ? { ...p, [itemId]: before } : p))
      setError(errorMessage(e))
    } finally {
      setSaving((n) => n - 1)
    }
  }

  async function handIn() {
    if (busy || saving > 0) return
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
    return <p className="rounded-lg border bg-card p-4 text-sm" data-testid="paper-done">Lucrarea a fost trimisă. Profesorul o corectează.</p>
  }

  return (
    <div className="space-y-6">
      {paper.photoItemId !== null && (
        <section className="space-y-2">
          <h2 className="font-semibold">1. Fotografiază fiecare pagină, în ordine</h2>
          <label className={cn(buttonVariants({ variant: 'outline' }),
            'cursor-pointer has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50', busy && 'pointer-events-none opacity-50')}>
            <input type="file" accept="image/*" capture="environment" multiple className="sr-only" disabled={busy}
              data-testid="paper-photo-input" onChange={(e) => void addPages(e.target.files)} />
            <Camera aria-hidden="true" />Fă o poză
          </label>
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
            <div className="flex flex-wrap gap-2">
              {photos.map((id, i) => (
                <img key={id} src={photoUrl(id)} alt={`Pagina ${i + 1}`} className="h-24 rounded border object-cover" />
              ))}
            </div>
          )}
        </section>
      )}

      {paper.choices.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-semibold">{paper.photoItemId !== null ? '2. ' : ''}Bifează literele de la grile, ca pe foaie</h2>
          <ul className="space-y-2">
            {paper.choices.map((choice) => (
              <li key={choice.itemId} className="flex items-center gap-3 text-sm" data-testid="paper-choice">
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
              </li>
            ))}
          </ul>
        </section>
      )}

      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button onClick={() => void handIn()} disabled={busy || saving > 0 || (paper.photoItemId !== null && photos.length === 0)}>
        {saving > 0 ? 'Se salvează…' : 'Trimite lucrarea'}
      </Button>
    </div>
  )
}
