import { useState, type FormEvent } from 'react'
import { HomeSection } from '@/components/home/HomeBits'
import { MathContent } from '@/components/MathContent'
import { RowMenu } from '@/components/RowMenu'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useConfirm } from '@/components/useConfirm'
import { saveLessonChecks, type LessonCheckInput } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { optionLetter } from '@/lib/format'
import { useLessonChecks, useRefresh } from '@/lib/queries'
import { queryKeys } from '@/lib/queryKeys'

/** What the server accepts for one chapter (LessonChecks.MAX_CHECKS). */
const MAX_CHECKS = 10
const MAX_OPTIONS = 4

/** The teacher's list of „Ai înțeles?” questions of a chapter. Every change saves the whole list. */
export function LessonChecksEditor({ chapterId }: { chapterId: number }) {
  const query = useLessonChecks(chapterId)
  const refresh = useRefresh()
  const { confirm, dialog: confirmDialog } = useConfirm()
  const [editing, setEditing] = useState<number | 'new' | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const checks: LessonCheckInput[] = (query.data ?? []).map(({ question, options, correctIndex, explanation }) =>
    ({ question, options, correctIndex, explanation }))

  async function save(next: LessonCheckInput[]) {
    await saveLessonChecks(chapterId, next)
    await refresh(queryKeys.chapters.checks(chapterId))
  }

  async function run(next: LessonCheckInput[]) {
    setBusy(true)
    setError(null)
    try {
      await save(next)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <HomeSection
      title={`Întrebări de verificare (${checks.length})`}
      action={
        <Button size="sm" disabled={busy || !query.data || checks.length >= MAX_CHECKS} onClick={() => setEditing('new')}>
          Adaugă întrebare de verificare
        </Button>
      }
    >
      <p className="text-sm text-muted-foreground">
        Apar sub lecție, la „Ai înțeles?”: elevul alege, vede imediat dacă e bine și de ce. Fără punctaj. Cel mult {MAX_CHECKS}.
      </p>
      {query.isError && !query.data && <p role="alert" className="text-sm text-destructive">{errorMessage(query.error)}</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {checks.map((check, i) => (
        <Card key={i} data-testid="lesson-check-row">
          <CardContent className="flex items-start justify-between gap-3 py-3">
            <div className="min-w-0 space-y-1 text-sm">
              <MathContent>{`${i + 1}. ${check.question}`}</MathContent>
              <p className="text-muted-foreground">
                Corect: {optionLetter(check.correctIndex)}) <MathContent inline>{check.options[check.correctIndex]}</MathContent>
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Button size="xs" variant="outline" disabled={busy} aria-label={`Editează întrebarea de verificare ${i + 1}`}
                      onClick={() => setEditing(i)}>Editează</Button>
              <RowMenu label={`Mai multe acțiuni pentru întrebarea de verificare ${i + 1}`} items={[
                ...(i > 0 ? [{ label: 'Mută mai sus', onClick: () => void run(checks.toSpliced(i - 1, 2, check, checks[i - 1])) }] : []),
                {
                  label: 'Șterge întrebarea', destructive: true, onClick: () => void (async () => {
                    const yes = await confirm({ title: `Ștergi întrebarea de verificare ${i + 1}?`, confirmLabel: 'Șterge întrebarea', destructive: true })
                    if (yes) await run(checks.toSpliced(i, 1))
                  })(),
                },
              ]} />
            </div>
          </CardContent>
        </Card>
      ))}
      {editing !== null && (
        <CheckDialog
          initial={editing === 'new' ? null : checks[editing]}
          onClose={() => setEditing(null)}
          onSubmit={(check) => save(editing === 'new' ? [...checks, check] : checks.with(editing, check))}
        />
      )}
      {confirmDialog}
    </HomeSection>
  )
}

function CheckDialog({ initial, onClose, onSubmit }: {
  initial: LessonCheckInput | null
  onClose: () => void
  onSubmit: (check: LessonCheckInput) => Promise<void>
}) {
  const [question, setQuestion] = useState(initial?.question ?? '')
  const [options, setOptions] = useState<string[]>(() => [...(initial?.options ?? []), '', '', '', ''].slice(0, MAX_OPTIONS))
  const [correct, setCorrect] = useState(initial?.correctIndex ?? 0)
  const [explanation, setExplanation] = useState(initial?.explanation ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const written = options.map((o) => o.trim())
  const ready = question.trim() !== '' && written.filter(Boolean).length >= 2 && written[correct] !== ''

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await onSubmit({
        question: question.trim(),
        options: written.filter(Boolean), // a box left empty is no option: the ones after it move up
        correctIndex: written.slice(0, correct).filter(Boolean).length,
        explanation: explanation.trim() || null,
      })
      onClose()
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={initial ? 'Editează întrebarea de verificare' : 'Întrebare de verificare nouă'} wide>
      <form className="flex flex-col gap-4" onSubmit={submit}>
        <div className="flex flex-col gap-2">
          <Label htmlFor="check-question">Întrebare</Label>
          <Textarea id="check-question" value={question} onChange={(e) => setQuestion(e.target.value)} rows={2} maxLength={1000}
                    placeholder="Cât este $\frac{1}{2} + \frac{1}{4}$?" autoFocus />
          {question.includes('$') && <MathContent className="rounded-lg bg-muted px-3 py-2 text-sm">{question}</MathContent>}
        </div>
        <fieldset className="space-y-2">
          <legend className="mb-1 text-sm font-medium">Variante (cel puțin două; bifează răspunsul corect)</legend>
          {options.map((option, i) => (
            <div key={i} className="flex items-center gap-2">
              <input type="radio" name="check-correct" aria-label={`Varianta ${optionLetter(i)} e corectă`} checked={correct === i}
                     onChange={() => setCorrect(i)} />
              <Input aria-label={`Varianta ${optionLetter(i)}`} value={option} maxLength={300}
                     onChange={(e) => setOptions(options.with(i, e.target.value))} />
            </div>
          ))}
        </fieldset>
        <div className="flex flex-col gap-2">
          <Label htmlFor="check-explanation">De ce (apare după răspuns, opțional)</Label>
          <Textarea id="check-explanation" value={explanation} onChange={(e) => setExplanation(e.target.value)} rows={2} maxLength={1000} />
          {explanation.includes('$') && <MathContent className="rounded-lg bg-muted px-3 py-2 text-sm">{explanation}</MathContent>}
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>Anulează</Button>
          <Button type="submit" disabled={busy || !ready}>{busy ? 'Se salvează…' : 'Salvează'}</Button>
        </div>
      </form>
    </Dialog>
  )
}
