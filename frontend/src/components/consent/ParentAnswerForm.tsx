import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ConsentPoints, Tick } from '@/components/consent/ConsentPoints'
import { type ConsentAnsweredBy, type ParentAnswer, type PrivacyInfo } from '@/lib/api'
import { aiSentence, asksAboutAi } from '@/lib/consent'
import { errorMessage } from '@/lib/errors'

/**
 * A parent's answer for one child: from the email (then they also write their name) or from their own account. To agree
 * they say who they are; refusing takes one more press, where they may also ask for the child's data to be deleted.
 */
export function ParentAnswerForm({ studentName, answeredBy, privacy, askName, startWithNo = false, onAnswer, onCancel }: {
  studentName: string
  answeredBy: ConsentAnsweredBy | null
  privacy: PrivacyInfo | null
  askName: boolean
  /** Opened by "Retrag acordul": straight to the second step. */
  startWithNo?: boolean
  onAnswer: (answer: ParentAnswer, parentName: string) => Promise<void>
  onCancel?: () => void
}) {
  const [name, setName] = useState('')
  const [guardian, setGuardian] = useState(false)
  const [ai, setAi] = useState(false)
  const [erase, setErase] = useState(false)
  const [refusing, setRefusing] = useState(startWithNo)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // The child answered as a 16-year-old: a parent's "no" counts only if they say the child is not.
  const overChild = answeredBy === 'STUDENT'

  async function send(agree: boolean) {
    if (agree && askName && name.trim().length < 3) {
      setError('Scrie-ți numele și prenumele.')
      return
    }
    if ((agree || overChild) && !guardian) {
      setError('Bifează că ești părintele sau tutorele legal.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await onAnswer({ agree, guardian, ai: agree && ai, erase: !agree && erase }, name.trim())
    } catch (e) {
      setError(errorMessage(e))
      setBusy(false)
    }
  }

  const guardianTick = (
    <Tick checked={guardian} onChange={setGuardian} disabled={busy}>
      Sunt părintele sau tutorele legal al lui {studentName}, care nu a împlinit 16 ani.
    </Tick>
  )
  const problem = error && <p role="alert" className="text-sm text-destructive">{error}</p>

  if (refusing) {
    return (
      <div className="space-y-3" data-testid="parent-refuses">
        <p className="text-sm">
          Contul lui {studentName} se oprește: nu mai poate intra în aplicație și nu mai primește nimic de la ea. Te poți
          răzgândi oricând.
        </p>
        {overChild && guardianTick}
        <Tick checked={erase} onChange={setErase} disabled={busy}>
          Vreau și ștergerea datelor lui {studentName}. Cineva îți răspunde în cel mult o lună.
        </Tick>
        {problem}
        <div className="flex flex-wrap gap-2">
          <Button variant="destructive" disabled={busy} onClick={() => void send(false)}>
            {busy ? 'Se trimite…' : 'Nu sunt de acord'}
          </Button>
          <Button variant="outline" disabled={busy} onClick={() => (startWithNo && onCancel ? onCancel() : setRefusing(false))}>
            Înapoi
          </Button>
        </div>
      </div>
    )
  }

  function agree(event: FormEvent) {
    event.preventDefault()
    void send(true)
  }

  return (
    <form className="space-y-3" onSubmit={agree} noValidate>
      <ConsentPoints name={studentName} privacy={privacy} />
      {askName && (
        <div className="flex flex-col gap-2">
          <Label htmlFor="parent-name">Numele tău</Label>
          <Input id="parent-name" autoComplete="name" maxLength={120} value={name} disabled={busy} onChange={(e) => setName(e.target.value)} />
        </div>
      )}
      {guardianTick}
      {privacy && asksAboutAi(privacy) && (
        <Tick checked={ai} onChange={setAi} disabled={busy}>
          <span className="font-medium">Opțional:</span> sunt de acord și cu funcțiile AI.{' '}
          <span className="text-muted-foreground">
            {aiSentence(privacy, `lui ${studentName}`)} Aplicația merge la fel și fără AI.
          </span>
        </Tick>
      )}
      {problem}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy}>{busy ? 'Se trimite…' : 'Sunt de acord'}</Button>
        <Button type="button" variant="outline" disabled={busy} onClick={() => { setError(null); setRefusing(true) }}>
          Nu sunt de acord
        </Button>
        {onCancel && <Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>Renunță</Button>}
      </div>
    </form>
  )
}
