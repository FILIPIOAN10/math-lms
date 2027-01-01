import { ChapterSelect } from '@/components/quiz/ChapterSelect'
import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { type ChapterOption, type QuizInput, type SchoolClass } from '@/lib/api'
import { attemptsLabel } from '@/lib/attempts'
import { errorMessage } from '@/lib/errors'
import { selectClass } from '@/lib/formClasses'

/** The limits offered for a test; a new one starts at the first. */
export const ATTEMPT_CHOICES = [1, 2, 3, 5]

// ---------- Quiz create/edit dialog ----------

export function QuizDialog({
  open,
  onClose,
  initialTitle,
  initialDescription,
  initialClassId,
  initialTimeLimit,
  initialPracticeAllowed,
  initialMaxAttempts,
  initialChapterId = null,
  archivedClassName = null,
  classes,
  chapters = [],
  onSubmit,
}: {
  open: boolean
  onClose: () => void
  initialTitle: string
  initialDescription: string
  initialClassId: number | null
  initialTimeLimit: number | null
  initialPracticeAllowed: boolean
  /** null = no limit */
  initialMaxAttempts: number | null
  initialChapterId?: number | null
  /** The test's class when it is in the archive: still on the list, so saving does not move the test. */
  archivedClassName?: string | null
  classes: SchoolClass[]
  chapters?: ChapterOption[]
  onSubmit: (input: QuizInput) => Promise<void>
}) {
  const [title, setTitle] = useState(initialTitle)
  const [description, setDescription] = useState(initialDescription)
  const [classId, setClassId] = useState(initialClassId === null ? '' : String(initialClassId))
  const [timeLimit, setTimeLimit] = useState(initialTimeLimit === null ? '' : String(initialTimeLimit))
  const [practiceAllowed, setPracticeAllowed] = useState(initialPracticeAllowed)
  const [maxAttempts, setMaxAttempts] = useState(initialMaxAttempts === null ? '' : String(initialMaxAttempts))
  // A limit set through the API may not be one of the choices: it stays on the list, so saving does not change it.
  const attemptChoices = initialMaxAttempts === null || ATTEMPT_CHOICES.includes(initialMaxAttempts)
    ? ATTEMPT_CHOICES
    : [...ATTEMPT_CHOICES, initialMaxAttempts].sort((a, b) => a - b)
  const [chapterId, setChapterId] = useState(initialChapterId === null ? '' : String(initialChapterId))
  // A quiz for one class may only use that class's chapters (the server checks it too).
  const offered = classId === '' ? chapters : chapters.filter((c) => String(c.schoolClassId) === classId)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const chapterTitle = chapters.find((c) => String(c.id) === chapterId)?.title
  const settingsSummary = [
    attemptsLabel(maxAttempts === '' ? null : Number(maxAttempts)),
    timeLimit.trim() === '' ? 'fără limită de timp' : `${timeLimit.trim()} min`,
    practiceAllowed ? 'cu exersare' : null,
    chapterTitle ? `capitol ${chapterTitle}` : null,
    description.trim() ? 'descriere' : null,
  ].filter((x): x is string => x !== null).join(' · ')

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      await onSubmit({
        title: title.trim(),
        description: description.trim() || null,
        schoolClassId: classId === '' ? null : Number(classId),
        timeLimitMinutes: timeLimit.trim() === '' ? null : Number(timeLimit),
        practiceAllowed,
        chapterId: chapterId === '' ? null : Number(chapterId),
        maxAttempts: maxAttempts === '' ? null : Number(maxAttempts),
      })
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()} title={initialTitle ? 'Editează testul' : 'Adaugă test'}>
      <form className="flex flex-col gap-4" onSubmit={submit}>
        <div className="flex flex-col gap-2">
          <Label htmlFor="qtitle">Titlu</Label>
          <Input id="qtitle" value={title} onChange={(e) => setTitle(e.target.value)} required autoFocus />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="qclass">Pentru clasa</Label>
          <select
            id="qclass"
            className={selectClass}
            value={classId}
            onChange={(e) => {
              setClassId(e.target.value)
              // a chapter of another class no longer fits
              if (e.target.value !== '' && !chapters.some((c) => String(c.id) === chapterId && String(c.schoolClassId) === e.target.value)) {
                setChapterId('')
              }
            }}
          >
            <option value="">Toți elevii</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
            {archivedClassName !== null && initialClassId !== null && (
              <option value={initialClassId}>{archivedClassName} · în arhivă</option>
            )}
          </select>
          <p className="text-xs text-muted-foreground">
            „Toți elevii” = orice elev activ îl vede. Altfel, doar elevii înscriși în clasa aleasă.
          </p>
        </div>
        {/* What a test rarely changes waits folded; the folded line says what it is set to. */}
        <details data-testid="quiz-settings" className="rounded-lg border px-3 py-2">
          <summary className="cursor-pointer text-sm font-medium">
            Setări
            <span data-testid="quiz-settings-summary" className="ml-2 font-normal text-muted-foreground">
              ({settingsSummary})
            </span>
          </summary>
          <div className="mt-3 flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="qdesc">Descriere (opțional)</Label>
              <Textarea id="qdesc" value={description} onChange={(e) => setDescription(e.target.value)} />
            </div>
            {chapters.length > 0 && (
              <div className="flex flex-col gap-2">
                <Label htmlFor="qchapter">Capitol (pentru harta pe capitole)</Label>
                <ChapterSelect id="qchapter" value={chapterId} onChange={setChapterId} chapters={offered} emptyLabel="— niciunul —" />
                <p className="text-xs text-muted-foreground">
                  Întrebările testului contează la acest capitol pe harta elevului, dacă nu le alegi altul fiecăruia.
                </p>
              </div>
            )}
            <div className="flex flex-col gap-2">
              <Label htmlFor="qlimit">Limită de timp (minute, opțional)</Label>
              <Input
                id="qlimit"
                type="number"
                inputMode="numeric"
                min={1}
                max={600}
                step={1}
                placeholder="fără limită"
                value={timeLimit}
                onChange={(e) => setTimeLimit(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Cronometrul pornește când elevul începe testul, iar serverul respinge răspunsurile după expirare.
                Încercările deja începute își păstrează timpul inițial.
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="qattempts">Câte încercări are elevul</Label>
              <select id="qattempts" className={selectClass} value={maxAttempts} onChange={(e) => setMaxAttempts(e.target.value)}>
                {attemptChoices.map((n) => (
                  <option key={n} value={n}>{attemptsLabel(n)}</option>
                ))}
                <option value="">Oricâte</option>
              </select>
              <p className="text-xs text-muted-foreground">
                Elevul vede răspunsurile corecte și baremul abia după ultima încercare; cu „Oricâte” nu le vede, decât
                dacă permiți exersarea. Dacă dai mai multe, contează cea mai mare notă. Exersarea nu se numără, iar când dai testul ca temă încercările pornesc din nou.
              </p>
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="qpractice" className="flex items-center gap-2 text-sm font-medium">
                <input
                  id="qpractice"
                  type="checkbox"
                  checked={practiceAllowed}
                  onChange={(e) => setPracticeAllowed(e.target.checked)}
                />
                Permite exersarea
              </label>
              <p className="text-xs text-muted-foreground">
                Elevii pot exersa testul fără notă, cu răspunsul corect afișat imediat după fiecare întrebare, fără cronometru
                și fără efect asupra progresului sau statisticilor. Atenție: exersarea dezvăluie răspunsurile — bifeaz-o
                doar pentru teste care pot servi ca material de exersare.
              </p>
            </div>
          </div>
        </details>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>Anulează</Button>
          <Button type="submit" disabled={busy || title.trim() === ''}>Salvează</Button>
        </div>
      </form>
    </Dialog>
  )
}
