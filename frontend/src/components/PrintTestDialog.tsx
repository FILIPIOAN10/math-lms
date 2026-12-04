import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { buttonVariants } from '@/components/ui/button'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { createPaperPrint as createRequest, type PrintCreated, type SchoolClass } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { printPageUrl, type AnswerSpace } from '@/lib/paperPrint'
import { selectClass } from '@/lib/formClasses'

interface Props {
  open: boolean
  onClose: () => void
  quiz: { id: number; title: string; schoolClassId: number | null }
  classes: SchoolClass[]
  /** Injected in tests. */
  createPaperPrint?: typeof createRequest
}

/**
 * 7.3 „Tipărește”: 1, 2 (A/B) or 4 (A–D) variants of the test for a class, each in its own shuffled order, with room
 * to solve, a header and (optionally) a QR code that opens the student's paper attempt. The printing is kept on the
 * server, so a reprint gives the same variants; the sheets and the barem open as separate pages to print.
 */
export function PrintTestDialog({ open, onClose, quiz, classes, createPaperPrint = createRequest }: Props) {
  const [classId, setClassId] = useState(quiz.schoolClassId ? String(quiz.schoolClassId) : classes.length === 1 ? String(classes[0].id) : '')
  const [variants, setVariants] = useState(2)
  const [space, setSpace] = useState<AnswerSpace>('m')
  const [qr, setQr] = useState(true)
  const [school, setSchool] = useState('')
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [created, setCreated] = useState<PrintCreated | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!classId) {
      setError('Alege clasa: codul QR deschide testul doar elevilor ei.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      setCreated(await createPaperPrint(quiz.id, Number(classId), variants))
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const options = { space, qr, school, date }
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()} title={`Tipărește „${quiz.title}”`}
      description="Foile pentru elevi și baremul separat, gata de tipărit pe A4.">
      {created ? (
        <div className="space-y-3 text-sm" data-testid="print-ready">
          <p>
            {created.variants === 1 ? 'O variantă' : `Variantele ${created.letters.join(', ')}`} pregătite. Retipărirea dă aceleași foi.
          </p>
          <div className="flex flex-wrap gap-2">
            <a href={printPageUrl(created.printId, options)} target="_blank" rel="noreferrer" className={buttonVariants({ size: 'sm' })}>
              Deschide foile pentru tipar
            </a>
            <a href={printPageUrl(created.printId, { ...options, barem: true })} target="_blank" rel="noreferrer"
              className={buttonVariants({ size: 'sm', variant: 'outline' })}>
              Deschide baremul
            </a>
            <Link to={`/admin/tipar/${created.printId}/scanare`} className={buttonVariants({ size: 'sm', variant: 'outline' })}>
              Scanez lucrările clasei
            </Link>
          </div>
          {qr && <p className="text-muted-foreground">După test, elevii scanează codul QR de pe foaie și își fotografiază lucrarea.</p>}
        </div>
      ) : (
        <form className="space-y-4" onSubmit={submit}>
          <div className="space-y-1">
            <Label htmlFor="print-class">Clasa</Label>
            <select id="print-class" className={selectClass} value={classId} onChange={(e) => setClassId(e.target.value)}>
              <option value="">Alege clasa…</option>
              {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <fieldset className="space-y-1">
            <legend className="text-sm font-medium">Variante</legend>
            <div className="flex gap-3 text-sm">
              {[1, 2, 4].map((n) => (
                <label key={n} className="flex items-center gap-1">
                  <input type="radio" name="print-variants" checked={variants === n} onChange={() => setVariants(n)} />
                  {n === 1 ? 'O variantă' : n === 2 ? '2 (A/B)' : '4 (A–D)'}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset className="space-y-1">
            <legend className="text-sm font-medium">Spațiu pentru rezolvare</legend>
            <div className="flex gap-3 text-sm">
              {([['s', 'mic'], ['m', 'mediu'], ['l', 'mare']] as const).map(([value, label]) => (
                <label key={value} className="flex items-center gap-1">
                  <input type="radio" name="print-space" checked={space === value} onChange={() => setSpace(value)} />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="print-school">Școala (antet)</Label>
              <Input id="print-school" value={school} maxLength={120} onChange={(e) => setSchool(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="print-date">Data</Label>
              <Input id="print-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={qr} onChange={(e) => setQr(e.target.checked)} />
            Cod QR pe fiecare foaie (elevul își fotografiază lucrarea direct în aplicație)
          </label>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>Renunță</Button>
            <Button type="submit" disabled={busy}>{busy ? 'Se pregătește…' : 'Pregătește foile'}</Button>
          </div>
        </form>
      )}
    </Dialog>
  )
}
