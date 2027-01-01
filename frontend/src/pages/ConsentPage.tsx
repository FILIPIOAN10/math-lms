import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Navigate } from 'react-router-dom'
import { ConsentPoints, PrivacyLink, Tick } from '@/components/consent/ConsentPoints'
import { ErrorState } from '@/components/ErrorState'
import { LoadingRows } from '@/components/LoadingCards'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuth } from '@/context/AuthContext'
import { agreeForMyself, askMyParent, type MyConsent } from '@/lib/api'
import { aiSentence, asksAboutAi } from '@/lib/consent'
import { errorMessage } from '@/lib/errors'
import { formatDate } from '@/lib/format'
import { useMyConsent, usePrivacyInfo } from '@/lib/queries'
import { usePageTitle } from '@/lib/usePageTitle'

/** While a parent or the teacher is awaited, how often the page looks for their answer by itself. */
const POLL_MS = 20_000

type Run = (action: () => Promise<void>) => Promise<boolean>

/** From 16 the student answers for themselves; the teacher confirms it. */
function OwnAnswer({ busy, run }: { busy: boolean; run: Run }) {
  const privacy = usePrivacyInfo().data ?? null
  const [ai, setAi] = useState(false)
  return (
    <div className="space-y-3">
      <ConsentPoints name={null} privacy={privacy} />
      {privacy && asksAboutAi(privacy) && (
        <Tick checked={ai} onChange={setAi} disabled={busy}>
          <span className="font-medium">Opțional:</span> sunt de acord și cu funcțiile AI.{' '}
          <span className="text-muted-foreground">{aiSentence(privacy, 'tale')} Aplicația merge la fel și fără AI.</span>
        </Tick>
      )}
      <p className="text-sm text-muted-foreground">După ce răspunzi, profesorul tău confirmă, apoi se deschide contul.</p>
      <Button disabled={busy} onClick={() => void run(() => agreeForMyself(ai))}>
        {busy ? 'Se trimite…' : 'Sunt de acord'}
      </Button>
    </div>
  )
}

/** Under 16: the request goes to the linked parent, or to the address written here. */
function AskParent({ linkedParent, busy, run, onSent }: {
  linkedParent: string | null
  busy: boolean
  run: Run
  onSent?: () => void
}) {
  const [email, setEmail] = useState('')
  const [wrong, setWrong] = useState(false)

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const input = event.currentTarget.querySelector<HTMLInputElement>('#parent-email')
    if (input && (email.trim() === '' || !input.validity.valid)) {
      setWrong(true)
      return
    }
    setWrong(false)
    if (await run(() => askMyParent(linkedParent ? null : email.trim()))) onSent?.()
  }

  return (
    <form className="space-y-3" onSubmit={(e) => void send(e)} noValidate>
      {linkedParent ? (
        <p className="text-sm">
          Cerem acordul părintelui tău, <strong>{linkedParent}</strong>. Primește un email și o notificare în contul lui.
        </p>
      ) : (
        <>
          <p className="text-sm">
            Sub 16 ani răspunde un părinte sau tutorele legal. Îi trimitem un email cu un link; nu îi trebuie cont. După ce
            răspunde, profesorul tău confirmă că adresa e a lui.
          </p>
          <div className="flex flex-col gap-2">
            <Label htmlFor="parent-email">Emailul părintelui</Label>
            <Input
              id="parent-email"
              type="email"
              autoComplete="off"
              maxLength={255}
              value={email}
              disabled={busy}
              aria-invalid={wrong}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
        </>
      )}
      {wrong && (
        <p role="alert" className="text-sm text-destructive">
          Adresa de email nu e corectă. Verific-o, de exemplu nume@exemplu.ro.
        </p>
      )}
      <Button type="submit" disabled={busy}>{busy ? 'Se trimite…' : 'Trimite cererea'}</Button>
    </form>
  )
}

/** The first visit: 16 or not. Neither answer is ticked in advance or pushed forward. */
function AgeQuestion({ consent, busy, run }: { consent: MyConsent; busy: boolean; run: Run }) {
  const [is16, setIs16] = useState<boolean | null>(null)
  return (
    <div className="space-y-4">
      <fieldset className="space-y-2">
        <legend className="mb-2 font-medium">Ai împlinit 16 ani?</legend>
        {[
          { value: true, label: 'Da, am 16 ani sau mai mult' },
          { value: false, label: 'Nu, am mai puțin de 16 ani' },
        ].map((option) => (
          <label
            key={option.label}
            className="flex items-center gap-2.5 rounded-lg border px-3 py-2.5 text-sm has-checked:border-primary has-checked:bg-primary/5"
          >
            <input
              type="radio"
              name="is16"
              className="size-4 accent-primary"
              checked={is16 === option.value}
              disabled={busy}
              onChange={() => setIs16(option.value)}
            />
            {option.label}
          </label>
        ))}
      </fieldset>
      {is16 === true && <OwnAnswer busy={busy} run={run} />}
      {is16 === false && <AskParent linkedParent={consent.linkedParent} busy={busy} run={run} />}
    </div>
  )
}

function Waiting({ consent, busy, run }: { consent: MyConsent; busy: boolean; run: Run }) {
  const [changing, setChanging] = useState(false)
  const [sentAgain, setSentAgain] = useState(false)
  return (
    <div className="space-y-4">
      <p className="text-sm">
        Am trimis cererea la <strong>{consent.parentEmail}</strong>, pe {formatDate(consent.sentAt)}. Când primim
        acordul, intri singur în aplicație de pe pagina asta.
      </p>
      <p className="text-sm text-muted-foreground">Nu găsește emailul? Roagă-l să caute și în Spam.</p>
      {sentAgain && <p role="status" className="text-sm text-success-foreground">✓ Am trimis emailul încă o dată.</p>}
      {changing ? (
        <AskParent linkedParent={null} busy={busy} run={run} onSent={() => setChanging(false)} />
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => void run(() => askMyParent(null)).then((sent) => setSentAgain(sent))}
          >
            Trimite din nou
          </Button>
          {consent.linkedParent === null && (
            <Button variant="outline" disabled={busy} onClick={() => { setSentAgain(false); setChanging(true) }}>
              Schimbă adresa
            </Button>
          )}
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        Ai de fapt 16 ani împliniți? Spune-i profesorului tău: te poate întreba aplicația din nou.
      </p>
    </div>
  )
}

const TITLES: Record<MyConsent['state'], { title: string; description: string }> = {
  NOT_ASKED: {
    title: 'Înainte să începi',
    description: 'Aplicația îți păstrează testele și notele, așa că are nevoie de un acord: al tău sau al unui părinte.',
  },
  WAITING: { title: 'Așteptăm acordul părintelui', description: 'Contul tău e gata. Mai lipsește un singur răspuns.' },
  TO_CONFIRM: { title: 'Așteptăm confirmarea profesorului', description: 'Răspunsul e notat. Mai lipsește un singur pas.' },
  REFUSED: { title: 'Contul tău e oprit', description: 'Un părinte nu a fost de acord cu contul sau și-a retras acordul.' },
  WITHDRAWN: { title: 'Contul tău e oprit', description: 'Ai retras acordul pentru cont.' },
  GIVEN: { title: 'Gata, poți intra', description: 'Acordul pentru contul tău e dat.' },
}

/**
 * `/acord` (V127): what a student sees until their account has an agreement. From 16 they give it themselves; under 16
 * the app asks a parent by email and waits here, and for the teacher where the app cannot tell who answered. No birth date is asked, nothing is ticked in advance.
 */
export function ConsentPage() {
  usePageTitle('Acordul pentru cont')
  const { user, loading, logout, refreshUser } = useAuth()
  const stopped = user?.consentNeeded === true
  const query = useMyConsent(stopped, POLL_MS)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const given = query.data?.state === 'GIVEN'

  // The answer came (here, or from a parent while this page waited): the account opens, and the redirect below leaves.
  useEffect(() => {
    if (stopped && given) void refreshUser().catch(() => undefined)
  }, [stopped, given, refreshUser])

  if (loading) return null
  if (!user) return <Navigate to="/login" replace />
  if (!stopped) return <Navigate to="/" replace />

  /** Runs one answer, then shows where the agreement stands now; false when the server said no. */
  async function run(action: () => Promise<void>): Promise<boolean> {
    setBusy(true)
    setError(null)
    try {
      await action()
      return true
    } catch (e) {
      setError(errorMessage(e))
      return false
    } finally {
      await query.refetch() // also after a refusal: a parent or the teacher may have answered meanwhile
      setBusy(false)
    }
  }

  const consent = query.data
  let body: ReactNode
  if (!consent) {
    body = query.isError
      ? <ErrorState message={errorMessage(query.error)} />
      : <LoadingRows rows={3} label="Se încarcă…" />
  } else if (consent.state === 'NOT_ASKED') {
    body = <AgeQuestion consent={consent} busy={busy} run={run} />
  } else if (consent.state === 'WAITING') {
    body = <Waiting consent={consent} busy={busy} run={run} />
  } else if (consent.state === 'TO_CONFIRM') {
    body = (
      <div className="space-y-4">
        <p className="text-sm">
          {consent.answeredBy === 'STUDENT' ? 'Ai spus că ai 16 ani împliniți.' : 'Un părinte a fost de acord, din email.'}{' '}
          Profesorul tău a primit o notificare. După ce confirmă, intri singur în aplicație de pe pagina asta.
        </p>
        <p className="text-xs text-muted-foreground">Răspunsul e greșit? Spune-i profesorului tău: te poate întreba aplicația din nou.</p>
      </div>
    )
  } else if (consent.state === 'REFUSED') {
    body = (
      <p className="text-sm">
        Dacă se răzgândește, poate răspunde din nou din același email sau îi poate spune profesorului tău.
      </p>
    )
  } else if (consent.state === 'WITHDRAWN') {
    body = (
      <div className="space-y-4">
        <p className="text-sm">
          Dacă te răzgândești, părintele tău poate răspunde din nou din emailul primit sau din contul lui, ori îi poate
          spune profesorului tău.
        </p>
        <p className="text-xs text-muted-foreground">
          Ai împlinit 16 ani? Spune-i profesorului tău: te poate întreba aplicația din nou.
        </p>
      </div>
    )
  } else {
    // The account opens by itself (above); the button is for when that one call did not get through.
    body = (
      <Button disabled={busy} onClick={() => void run(refreshUser)}>
        {busy ? 'Se deschide…' : 'Intră în aplicație'}
      </Button>
    )
  }
  const { title, description } = TITLES[consent?.state ?? 'NOT_ASKED']

  return (
    <main className="flex min-h-screen items-center justify-center paper-grid p-4">
      <Card className="w-full max-w-lg">
        <CardHeader>
          <CardTitle className="text-2xl"><h1>{title}</h1></CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {body}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-sm">
            <span className="text-muted-foreground">
              {user.email} · <PrivacyLink newTab />
            </span>
            <Button variant="ghost" size="sm" onClick={() => void logout()}>Deconectează-te</Button>
          </div>
        </CardContent>
      </Card>
    </main>
  )
}
