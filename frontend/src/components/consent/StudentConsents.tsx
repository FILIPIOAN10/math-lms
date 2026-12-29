import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Tick } from '@/components/consent/ConsentPoints'
import { DataTable, Td, Th, Tr } from '@/components/DataTable'
import { FilterSelect } from '@/components/FilterBar'
import { LoadFailed } from '@/components/LoadFailed'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  askParentOf,
  askStudentAgain,
  confirmConsents,
  recordPaperConsents,
  withdrawConsentOf,
  type AdminUserSummary,
  type StudentConsent,
} from '@/lib/api'
import { asksAboutAi, consentStatus, toConfirmText } from '@/lib/consent'
import { errorMessage } from '@/lib/errors'
import { roCount } from '@/lib/format'
import { usePrivacyInfo, useStudentConsents } from '@/lib/queries'
import { toast } from '@/lib/toast'

/** Confirms these answers, exactly as they are on the screen. */
const confirmAnswers = (consents: StudentConsent[]) =>
  confirmConsents(consents.map((consent) => ({ studentId: consent.studentId, answeredAt: consent.answeredAt! })))

/** The tick for the AI functions on a paper agreement, shown only where one of them is on. */
function PaperAiTick({ checked, onChange, disabled }: { checked: boolean; onChange: (on: boolean) => void; disabled: boolean }) {
  const privacy = usePrivacyInfo().data ?? null
  if (!asksAboutAi(privacy)) return null
  return <Tick checked={checked} onChange={onChange} disabled={disabled}>Pe hârtie e bifat și acordul pentru funcțiile AI</Tick>
}

/** One student's agreement: where it stands and everything the teacher can do about it. */
export function StudentConsentDialog({ student, consent, onClose, onDone }: {
  student: AdminUserSummary
  consent: StudentConsent
  onClose: () => void
  onDone: () => Promise<unknown>
}) {
  const toConfirm = consent.state === 'TO_CONFIRM'
  // While an answer waits, the form is for another address than the one it came from.
  const [email, setEmail] = useState(toConfirm ? '' : consent.parentEmail ?? '')
  const [ai, setAi] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const given = consent.state === 'GIVEN'
  const byStudent = consent.answeredBy === 'STUDENT'
  const canAsk = !given || byStudent

  async function run(action: () => Promise<void>, said: string) {
    setBusy(true)
    setError(null)
    try {
      await action()
      await onDone()
      toast({ tone: 'success', message: said })
      onClose()
    } catch (e) {
      setError(errorMessage(e))
      setBusy(false)
    }
  }

  function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const input = event.currentTarget.querySelector<HTMLInputElement>('#consent-parent-email')
    if (input && (email.trim() === '' || !input.validity.valid)) {
      setError('Adresa de email nu e corectă. Verific-o, de exemplu nume@exemplu.ro.')
      return
    }
    void run(() => askParentOf(student.id, student.parentId === null ? email.trim() : null), 'Cererea a plecat pe email.')
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }} title={`Acordul pentru contul lui ${student.fullName}`}>
      <div className="space-y-4 text-sm">
        <p data-testid="consent-status">
          {consentStatus(consent)}.{consent.parentName && !toConfirm && ` Părintele: ${consent.parentName}.`}{(given || toConfirm) && consent.ai && ' Și pentru funcțiile AI.'}
          {!given && (toConfirm ? ' Contul se deschide după ce confirmi.' : ' Contul e oprit până la acord.')}
        </p>
        {toConfirm && (
          <Button disabled={busy} onClick={() => void run(() => confirmAnswers([consent]), 'Confirmat. Contul e deschis.')}>
            {byStudent ? 'Confirm: are 16 ani' : 'Confirm: e părintele'}
          </Button>
        )}
        {consent.erasureRequested && (
          <p className="text-destructive">
            Părintele cere ștergerea datelor: un administrator o face cu „Șterge elevul”, în cel mult o lună.
          </p>
        )}
        {canAsk && (
          <form className="space-y-2" onSubmit={ask} noValidate>
            {toConfirm && !byStudent && (
              <p className="text-muted-foreground">Nu e părintele? Trimite cererea la adresa lui; primul link nu mai merge.</p>
            )}
            {byStudent && <p className="text-muted-foreground">Nu are 16 ani? Cere acordul unui părinte; până răspunde, contul {given ? 'se oprește' : 'rămâne oprit'}.</p>}
            {student.parentId === null ? (
              <>
                <Label htmlFor="consent-parent-email">Emailul părintelui</Label>
                <Input id="consent-parent-email" type="email" maxLength={255} autoComplete="off" value={email} disabled={busy}
                       onChange={(e) => setEmail(e.target.value)} />
              </>
            ) : (
              <p className="text-muted-foreground">Cererea merge la {student.parentName}, părintele legat de elev.</p>
            )}
            <Button type="submit" disabled={busy}>{consent.state === 'WAITING' ? 'Trimite din nou' : 'Trimite cererea'}</Button>
          </form>
        )}
        {canAsk && (
          <div className="space-y-2 border-t pt-3">
            <PaperAiTick checked={ai} onChange={setAi} disabled={busy} />
            <Button variant="outline" disabled={busy} onClick={() => void run(() => recordPaperConsents([student.id], ai), 'Acordul e notat.')}>
              Am acordul pe hârtie
            </Button>
          </div>
        )}
        {error && <p role="alert" className="text-destructive">{error}</p>}
        <div className="flex flex-wrap gap-2 border-t pt-3">
          {given && !byStudent && (
            <Button variant="outline" disabled={busy} onClick={() => void run(() => withdrawConsentOf(student.id), 'Am notat. Contul elevului e oprit.')}>
              Părintele a retras acordul
            </Button>
          )}
          {consent.state !== 'NOT_ASKED' && (
            <Button variant="ghost" disabled={busy} onClick={() => void run(() => askStudentAgain(student.id), 'Elevul e întrebat din nou la următoarea intrare.')}>
              Întreabă din nou elevul
            </Button>
          )}
          <Button variant="ghost" disabled={busy} onClick={onClose}>Închide</Button>
        </div>
      </div>
    </Dialog>
  )
}

/**
 * On „Elevi și părinți”, only while there are any: the answers the app cannot check, a student who says they are 16 or a
 * parent's from an address the student typed. No "tick all" here: each one is a question for the teacher.
 */
export function ConsentsToConfirmCard({ students, classesOf, onOpen }: {
  students: AdminUserSummary[]
  classesOf: (studentId: number) => string[]
  onOpen: (studentId: number) => void
}) {
  const query = useStudentConsents()
  const [ticked, setTicked] = useState<Set<number>>(new Set())
  const [busy, setBusy] = useState(false)
  const byId = new Map((query.data ?? []).map((consent) => [consent.studentId, consent]))
  const rows = students.flatMap((student) => {
    const consent = byId.get(student.id)
    return consent?.state === 'TO_CONFIRM' ? [{ student, consent }] : []
  })
  if (rows.length === 0) return null
  const chosen = rows.filter((row) => ticked.has(row.student.id)).map((row) => row.consent)

  async function confirm(consents: StudentConsent[]) {
    setBusy(true)
    try {
      await confirmAnswers(consents)
      setTicked(new Set())
      toast({ tone: 'success', message: consents.length === 1 ? 'Confirmat. Contul e deschis.' : `${roCount(consents.length, 'cont deschis', 'conturi deschise')}.` })
    } catch (e) {
      toast({ tone: 'danger', message: errorMessage(e) }) // not in the card: it may be gone with its last row
    } finally {
      await query.refetch() // also after a refusal: an answer has changed meanwhile
      setBusy(false)
    }
  }

  return (
    <Card data-testid="consents-to-confirm" className="ring-primary/40">
      <CardHeader>
        <CardTitle className="text-xl">De confirmat ({rows.length})</CardTitle>
        <CardDescription>
          Aplicația nu poate afla singură cine a răspuns. Confirmă doar dacă știi: adresa e a părintelui (întreabă-l la ședință
          sau la telefon) ori elevul a împlinit 16 ani. Până atunci contul e oprit.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <DataTable label="Răspunsuri de confirmat">
          <thead>
            <tr>
              <Th>Elev</Th>
              <Th>Răspunsul</Th>
              <Th><span className="sr-only">Acțiuni</span></Th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ student, consent }) => (
              <Tr key={student.id}>
                <Td>
                  <StudentTick
                    student={student}
                    classes={classesOf(student.id)}
                    checked={ticked.has(student.id)}
                    disabled={busy}
                    onToggle={() => setTicked((old) => toggled(old, student.id))}
                  />
                </Td>
                <Td className="break-words">{toConfirmText(consent)}{consent.ai && ' · și pentru funcțiile AI'}</Td>
                <Td numeric>
                  <span className="inline-flex flex-wrap justify-end gap-2">
                    <Button size="sm" disabled={busy} aria-label={`Confirm: ${student.fullName}`} onClick={() => void confirm([consent])}>
                      Confirm
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      aria-label={`${consent.answeredBy === 'STUDENT' ? 'Nu are 16 ani' : 'Nu e părintele'}: ${student.fullName}`}
                      onClick={() => onOpen(student.id)}
                    >
                      {consent.answeredBy === 'STUDENT' ? 'Nu are 16 ani' : 'Nu e părintele'}
                    </Button>
                  </span>
                </Td>
              </Tr>
            ))}
          </tbody>
        </DataTable>
        {chosen.length > 1 && (
          <Button size="sm" disabled={busy} onClick={() => void confirm(chosen)}>Confirm cei bifați ({chosen.length})</Button>
        )}
      </CardContent>
    </Card>
  )
}

/** The same ticks with this student's put or taken away. */
function toggled(ticked: Set<number>, id: number): Set<number> {
  const next = new Set(ticked)
  if (!next.delete(id)) next.add(id)
  return next
}

/** A row's tick, with the student's name and classes. */
function StudentTick({ student, classes, checked, disabled, onToggle }: {
  student: AdminUserSummary
  classes: string[]
  checked: boolean
  disabled: boolean
  onToggle: () => void
}) {
  return (
    <label className="flex items-center gap-2.5">
      <input
        type="checkbox"
        className="size-4 shrink-0 accent-primary"
        checked={checked}
        disabled={disabled}
        onChange={onToggle}
      />
      <span>
        <span className="font-medium">{student.fullName}</span>
        {classes.length > 0 && <span className="block text-xs text-muted-foreground">{classes.join(', ')}</span>}
      </span>
    </label>
  )
}

/** Rows shown before „Arată toți”: a new class of 30 must not push the list of students off the screen. */
const SHOWN_AT_FIRST = 8

/**
 * On „Elevi și părinți”, only while someone is missing: the students whose account waits for the agreement, with the one
 * thing to do on each row and, for papers brought to school (a class at a time), one button for all those ticked.
 */
export function MissingConsentsCard({ students, classesOf, onOpen }: {
  students: AdminUserSummary[]
  classesOf: (studentId: number) => string[]
  onOpen: (studentId: number) => void
}) {
  const query = useStudentConsents()
  const [className, setClassName] = useState('')
  const [expanded, setExpanded] = useState(false)
  const [ticked, setTicked] = useState<Set<number>>(new Set())
  const [ai, setAi] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (query.isError && !query.data) return <LoadFailed message="Acordul părinților nu s-a încărcat." onRetry={() => void query.refetch()} />
  const byId = new Map((query.data ?? []).map((consent) => [consent.studentId, consent]))
  const missing = students.flatMap((student) => {
    const consent = byId.get(student.id)
    return consent && consent.state !== 'GIVEN' && consent.state !== 'TO_CONFIRM' ? [{ student, consent, classes: classesOf(student.id) }] : []
  })
  if (missing.length === 0) return null
  const classNames = [...new Set(missing.flatMap((row) => row.classes))]
    .sort((a, b) => a.localeCompare(b, 'ro', { numeric: true }))
  // A class whose last student just got the agreement is no longer in the list: back to everybody.
  const inClass = classNames.includes(className) ? missing.filter((row) => row.classes.includes(className)) : missing
  const shown = expanded ? inClass : inClass.slice(0, SHOWN_AT_FIRST)
  const chosen = inClass.filter((row) => ticked.has(row.student.id)).map((row) => row.student.id)
  const all = chosen.length === inClass.length

  async function onPaper() {
    setBusy(true)
    setError(null)
    try {
      await recordPaperConsents(chosen, ai)
      await query.refetch()
      setTicked(new Set())
      setAi(false)
      toast({ tone: 'success', message: `${roCount(chosen.length, 'acord notat', 'acorduri notate')}.` })
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card data-testid="missing-consents">
      <CardHeader>
        <CardTitle className="text-xl">Acordul părinților ({missing.length})</CardTitle>
        <CardDescription>
          Conturile acestor elevi sunt oprite până la acord: al părintelui sau, de la 16 ani, al elevului. Elevul e întrebat
          la prima intrare; tu poți trimite cererea sau bifa acordurile primite pe hârtie.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex min-h-9 flex-wrap items-center gap-3 text-sm">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              className="size-4 accent-primary"
              checked={all}
              disabled={busy}
              onChange={() => {
                setExpanded(true) // whoever is ticked is also on the screen
                setTicked(all ? new Set() : new Set(inClass.map((row) => row.student.id)))
              }}
            />
            <span>Bifează toți</span>
          </label>
          {classNames.length > 1 && (
            <FilterSelect
              label="Clasa elevilor fără acord"
              value={classNames.includes(className) ? className : ''}
              onChange={setClassName}
              options={[{ value: '', label: 'Toate clasele' }, ...classNames.map((name) => ({ value: name, label: name }))]}
            />
          )}
          {chosen.length > 0 && (
            <>
              <Button size="sm" disabled={busy} onClick={() => void onPaper()}>
                Am acordul pe hârtie ({chosen.length})
              </Button>
              <PaperAiTick checked={ai} onChange={setAi} disabled={busy} />
            </>
          )}
          <Link to="/admin/acord/tipar" className={buttonVariants({ variant: 'outline', size: 'sm' })}>Formular de tipărit</Link>
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DataTable label="Elevi fără acord">
          <thead>
            <tr>
              <Th>Elev</Th>
              <Th>Unde a rămas</Th>
              <Th><span className="sr-only">Acțiuni</span></Th>
            </tr>
          </thead>
          <tbody>
            {shown.map(({ student, consent, classes }) => (
              <Tr key={student.id}>
                <Td>
                  <StudentTick
                    student={student}
                    classes={classes}
                    checked={ticked.has(student.id)}
                    disabled={busy}
                    onToggle={() => setTicked((old) => toggled(old, student.id))}
                  />
                </Td>
                <Td className={consent.state === 'REFUSED' ? 'text-destructive' : 'text-muted-foreground'}>{consentStatus(consent)}</Td>
                <Td numeric>
                  <Button
                    size="sm"
                    variant="outline"
                    aria-label={`${consent.state === 'NOT_ASKED' ? 'Trimite cererea' : 'Detalii'}: ${student.fullName}`}
                    onClick={() => onOpen(student.id)}
                  >
                    {consent.state === 'NOT_ASKED' ? 'Trimite cererea' : 'Detalii'}
                  </Button>
                </Td>
              </Tr>
            ))}
          </tbody>
        </DataTable>
        {shown.length < inClass.length && (
          <Button variant="ghost" size="sm" onClick={() => setExpanded(true)}>Arată toți cei {inClass.length}</Button>
        )}
      </CardContent>
    </Card>
  )
}
