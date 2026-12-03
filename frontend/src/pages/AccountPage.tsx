import { useCallback, useEffect, useId, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { PasswordInput } from '@/components/PasswordInput'
import { HomeSection } from '@/components/home/HomeBits'
import { InstallAppSection } from '@/components/InstallApp'
import { PageHeader } from '@/components/PageHeader'
import { TwoFactorSection } from '@/components/TwoFactorSection'
import { useConfirm } from '@/components/useConfirm'
import { useAuth } from '@/context/AuthContext'
import {
  ApiError,
  changePassword,
  getAccount,
  listSessions,
  logoutAll,
  requestAccountErasure,
  requestMyData,
  resetTour,
  revokeSession,
  setWeeklyDigest,
  type Account,
  type DeviceSession,
  type ExportOutcome,
} from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { formatDate } from '@/lib/format'
import { roleLabel } from '@/lib/roles'
import { chooseTheme, readThemeChoice, type ThemeChoice } from '@/lib/theme'
import { chooseTextSize, readTextSize, type TextSize } from '@/lib/textSize'
import { LoadingCards } from '@/components/LoadingCards'

const okText = 'text-sm text-success-foreground'

function Field({ label, type, ...props }: { label: string } & React.ComponentProps<typeof Input>) {
  const id = useId()
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      {type === 'password' ? <PasswordInput id={id} {...props} /> : <Input id={id} type={type} {...props} />}
    </div>
  )
}

// ---------- Profile ----------

function signInMethods(account: Account): string {
  if (account.hasPassword && account.googleLinked) return 'Email și parolă, Google'
  if (account.googleLinked) return 'Google'
  return 'Email și parolă'
}

const THEMES: { value: ThemeChoice; label: string; hint: string }[] = [
  { value: 'light', label: 'Luminos', hint: 'fundal deschis' },
  { value: 'dark', label: 'Întunecat', hint: 'mai odihnitor seara' },
  { value: 'system', label: 'Ca sistemul', hint: 'urmează telefonul sau calculatorul' },
]

const TEXT_SIZES: { value: TextSize; label: string }[] = [
  { value: 'normal', label: 'Normal' },
  { value: 'large', label: 'Mare' },
  { value: 'xlarge', label: 'Foarte mare' },
]

/** Light or dark and the text size, for this browser only (each phone or computer keeps its own). */
function AppearanceSection() {
  const [choice, setChoice] = useState<ThemeChoice>(readThemeChoice)
  const [size, setSize] = useState<TextSize>(readTextSize)
  const name = useId()
  const sizeName = useId()
  return (
    <HomeSection title="Aspect">
      <Card>
        <CardContent className="py-4">
          <fieldset className="space-y-2 text-sm">
            <legend className="mb-2 text-muted-foreground">Doar pe acest dispozitiv.</legend>
            {THEMES.map((t) => (
              <label key={t.value} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 has-checked:border-primary sm:min-h-0">
                <input
                  type="radio"
                  name={name}
                  value={t.value}
                  checked={choice === t.value}
                  onChange={() => {
                    setChoice(t.value)
                    chooseTheme(t.value)
                  }}
                  aria-label={t.label}
                />
                <span className="font-medium">{t.label}</span>
                <span className="text-muted-foreground">{t.hint}</span>
              </label>
            ))}
          </fieldset>
          <fieldset className="mt-4 space-y-2 text-sm" data-testid="text-size">
            <legend className="mb-2 font-medium">Text</legend>
            <div className="grid grid-cols-3 gap-2">
              {TEXT_SIZES.map((t) => (
                <label key={t.value} className="flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border px-2 py-2 has-checked:border-primary sm:min-h-0">
                  <input
                    type="radio"
                    name={sizeName}
                    value={t.value}
                    checked={size === t.value}
                    onChange={() => {
                      setSize(t.value)
                      chooseTextSize(t.value)
                    }}
                    aria-label={`Text ${t.label}`}
                  />
                  <span className="font-medium">{t.label}</span>
                </label>
              ))}
            </div>
            <p className="rounded-lg bg-muted/50 px-3 py-2 text-muted-foreground" aria-live="polite">
              Previzualizare: Rezolvă ecuația 2x + 1 = 7.
            </p>
          </fieldset>
        </CardContent>
      </Card>
    </HomeSection>
  )
}

/**
 * A + C: the weekly summary email (students and parents; the in-app summary stays either way) and the guided tour
 * once more.
 */
function GuideSection({ account }: { account: Account }) {
  const { refreshUser } = useAuth()
  const navigate = useNavigate()
  const [digest, setDigest] = useState(account.weeklyDigestEnabled !== false)
  const [error, setError] = useState<string | null>(null)
  const withDigest = account.role === 'STUDENT' || account.role === 'PARENT'

  async function toggle(on: boolean) {
    setError(null)
    setDigest(on)
    try {
      await setWeeklyDigest(on)
    } catch (e) {
      setDigest(!on)
      setError(errorMessage(e))
    }
  }

  async function tourAgain() {
    setError(null)
    try {
      await resetTour()
      await refreshUser()
      navigate('/')
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  return (
    <HomeSection title="Ghid și rezumat">
      <Card>
        <CardContent className="space-y-3 py-4 text-sm">
          {withDigest && (
            <label className="flex min-h-11 cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                className="mt-1 size-4"
                checked={digest}
                onChange={(e) => void toggle(e.target.checked)}
                data-testid="digest-email-toggle"
              />
              <span>
                <span className="block font-medium">Rezumatul săptămânii pe email</span>
                <span className="text-muted-foreground">Lunea dimineața: ce s-a lucrat în săptămâna dinainte. În aplicație îl vezi oricum.</span>
              </span>
            </label>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-muted-foreground">Turul scurt prin meniu, ca la prima intrare.</p>
            <Button variant="outline" size="sm" onClick={() => void tourAgain()}>Arată din nou turul</Button>
          </div>
          {error && <p role="alert" className="text-destructive">{error}</p>}
        </CardContent>
      </Card>
    </HomeSection>
  )
}

function Profile({ account }: { account: Account }) {
  return (
    <HomeSection title="Profil">
      <Card>
        <CardContent className="grid gap-x-6 gap-y-2 py-4 text-sm sm:grid-cols-[auto_1fr]">
          <span className="text-muted-foreground">Nume</span>
          <span className="font-medium">{account.fullName}</span>
          <span className="text-muted-foreground">Email</span>
          <span className="break-all">{account.email}</span>
          <span className="text-muted-foreground">Rol</span>
          <span>{roleLabel(account.role)}</span>
          <span className="text-muted-foreground">Conectare</span>
          <span>{signInMethods(account)}</span>
        </CardContent>
      </Card>
    </HomeSection>
  )
}

// ---------- Password ----------

function PasswordSection({ account, onChanged }: { account: Account; onChanged: () => void }) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [repeat, setRepeat] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setDone(false)
    if (next.length < 8) {
      setError('Parola nouă trebuie să aibă cel puțin 8 caractere.')
      return
    }
    if (next !== repeat) {
      setError('Parolele noi nu coincid.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await changePassword(current, next)
      setCurrent('')
      setNext('')
      setRepeat('')
      setDone(true)
      onChanged()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <HomeSection title="Parola">
      <Card>
        <CardContent className="py-4">
          {!account.hasPassword ? (
            <div className="space-y-3 text-sm">
              <p className="text-muted-foreground">
                Te conectezi cu Google, deci contul nu are o parolă proprie. Dacă vrei să te poți conecta și cu email și parolă,
                setează una prin emailul de resetare.
              </p>
              <Link to="/forgot-password" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
                Setează o parolă
              </Link>
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-3" noValidate>
              <Field label="Parola actuală" type="password" autoComplete="current-password" value={current}
                     onChange={(e) => setCurrent(e.target.value)} disabled={busy} />
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Parola nouă" type="password" autoComplete="new-password" value={next}
                       onChange={(e) => setNext(e.target.value)} disabled={busy} />
                <Field label="Repetă parola nouă" type="password" autoComplete="new-password" value={repeat}
                       onChange={(e) => setRepeat(e.target.value)} disabled={busy} />
              </div>
              <p className="text-xs text-muted-foreground">
                Cel puțin 8 caractere. După schimbare, celelalte dispozitive sunt deconectate; acesta rămâne conectat.
              </p>
              {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
              {done && <p role="status" className={okText}>✓ Parola a fost schimbată. Celelalte dispozitive au fost deconectate.</p>}
              <Button type="submit" disabled={busy || current === '' || next === ''}>
                {busy ? 'Se schimbă...' : 'Schimbă parola'}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </HomeSection>
  )
}

// ---------- Sessions ----------

function SessionsSection({ sessions, reload, onLogoutAll }: {
  sessions: DeviceSession[] | null
  reload: () => Promise<void>
  onLogoutAll: () => void
}) {
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function revoke(s: DeviceSession) {
    setBusy(s.sessionId)
    setError(null)
    try {
      await revokeSession(s.sessionId)
      await reload()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(null)
    }
  }

  return (
    <HomeSection
      title="Dispozitive conectate"
      action={<Button size="sm" variant="outline" onClick={onLogoutAll}>Deconectează-te de peste tot</Button>}
    >
      <Card>
        <CardContent className="divide-y py-1">
          {sessions === null ? (
            <p className="py-3 text-sm text-muted-foreground">Se încarcă...</p>
          ) : sessions.length === 0 ? (
            <p className="py-3 text-sm text-muted-foreground">Nicio sesiune activă.</p>
          ) : (
            sessions.map((s) => (
              <div key={s.sessionId} data-testid="session-row" className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-3">
                <div className="min-w-0 text-sm">
                  <p className="font-medium">
                    {s.deviceInfo}
                    {s.current && (
                      <span className="ml-2 rounded-md bg-success/15 px-1.5 py-0.5 text-xs font-medium text-success-foreground">
                        Acest dispozitiv
                      </span>
                    )}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    IP {s.ipAddress} · folosit ultima dată {formatDate(new Date(s.lastUsedAt).toISOString())}
                  </p>
                </div>
                {!s.current && (
                  <Button size="sm" variant="ghost" onClick={() => revoke(s)} disabled={busy === s.sessionId}
                          aria-label={`Deconectează ${s.deviceInfo}`}>
                    Deconectează
                  </Button>
                )}
              </div>
            ))
          )}
          {error && <p role="alert" className="py-2 text-sm text-destructive">{error}</p>}
        </CardContent>
      </Card>
    </HomeSection>
  )
}

// ---------- Data export ----------

const EXPORT_SAID: Record<ExportOutcome, string> = {
  QUEUED: 'Pregătim arhiva. Când e gata, primești pe email un link de descărcare (merge o singură dată, 7 zile).',
  ALREADY_BUILDING: 'Arhiva se pregătește deja. Primești linkul pe email imediat ce e gata.',
  LINK_RESENT: 'Arhiva e gata: ți-am trimis pe email un link nou de descărcare.',
}

function DataSection({ email }: { email: string }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [said, setSaid] = useState<string | null>(null)

  async function ask() {
    setBusy(true)
    setError(null)
    setSaid(null)
    try {
      setSaid(`${EXPORT_SAID[await requestMyData()]} (${email})`)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <HomeSection title="Datele tale">
      <Card>
        <CardContent className="space-y-3 py-4 text-sm">
          <p className="text-muted-foreground">
            O arhivă ZIP cu tot ce știe aplicația despre tine: profilul, clasele, testele date cu răspunsurile și notele,
            comentariile profesorului și pozele încărcate. O pregătim în fundal și îți trimitem linkul pe email.
          </p>
          {error && <p role="alert" className="text-destructive">{error}</p>}
          {said && <p role="status" className={okText}>✓ {said}</p>}
          <Button variant="outline" onClick={ask} disabled={busy}>
            {busy ? 'Se trimite...' : 'Cere datele mele'}
          </Button>
        </CardContent>
      </Card>
    </HomeSection>
  )
}

// ---------- Erasure ----------

function EraseSection({ account, confirm }: {
  account: Account
  confirm: ReturnType<typeof useConfirm>['confirm']
}) {
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)

  async function request() {
    const yes = await confirm({
      title: 'Ștergi contul?',
      body: 'Îți trimitem un email cu un link de confirmare. Contul se șterge abia când deschizi linkul.',
      confirmLabel: 'Trimite emailul',
      destructive: true,
    })
    if (!yes) return
    setBusy(true)
    setError(null)
    try {
      await requestAccountErasure(account.hasPassword ? password : null)
      setPassword('')
      setSent(true)
    } catch (e) {
      // This endpoint answers a wrong password with 401 (it re-checks the credentials, like a login).
      setError(e instanceof ApiError && e.status === 401 ? 'Parola nu e corectă.' : errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <HomeSection title="Șterge contul">
      <Card className="ring-destructive/30">
        <CardContent className="space-y-3 py-4 text-sm">
          <p className="text-muted-foreground">
            Datele tale personale se șterg: numele, emailul, parola, înscrierile, pozele și comentariile profesorului.
            Notele rămân în statisticile clasei, dar fără numele tău. Nu se poate anula.
          </p>
          {(account.role === 'ADMIN' || account.role === 'TEACHER') && (
            <p className="text-muted-foreground" data-testid="staff-erase-note">
              Ca profesor: clasele și testele tale trebuie date întâi altui profesor (o face un administrator), iar
              ultimul administrator nu poate pleca.
            </p>
          )}
          {account.hasPassword && (
            <div className="max-w-xs">
              <Field label="Parola (pentru confirmare)" type="password" autoComplete="current-password" value={password}
                     onChange={(e) => setPassword(e.target.value)} disabled={busy} />
            </div>
          )}
          {error && <p role="alert" className="text-destructive">{error}</p>}
          {sent && (
            <p role="status" className={okText}>
              ✓ Ți-am trimis un email la {account.email}. Deschide linkul din el ca să confirmi ștergerea.
            </p>
          )}
          <Button variant="destructive" onClick={request} disabled={busy || (account.hasPassword && password === '')}>
            Șterge contul
          </Button>
        </CardContent>
      </Card>
    </HomeSection>
  )
}

// ---------- Page ----------

/**
 * "Contul meu", for every role: who you are, the password, the devices signed in, your data (GDPR Art. 15) and
 * deleting the account (Art. 17, confirmed by email). Everything acts on the signed-in account only.
 */
export function AccountPage() {
  const { logout } = useAuth()
  const { confirm, dialog } = useConfirm()
  const [account, setAccount] = useState<Account | null>(null)
  const [sessions, setSessions] = useState<DeviceSession[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  const reloadSessions = useCallback(
    () => listSessions().then(setSessions).catch((e) => setError(errorMessage(e))),
    [],
  )

  useEffect(() => {
    let cancelled = false
    getAccount()
      .then((a) => !cancelled && setAccount(a))
      .catch((e) => !cancelled && setError(errorMessage(e)))
    listSessions()
      .then((s) => !cancelled && setSessions(s))
      .catch(() => !cancelled && setSessions([]))
    return () => {
      cancelled = true
    }
  }, [])

  async function signOutEverywhere() {
    const yes = await confirm({
      title: 'Te deconectezi de peste tot?',
      body: 'Toate dispozitivele, inclusiv acesta, vor trebui să se conecteze din nou.',
      confirmLabel: 'Deconectează-te',
    })
    if (!yes) return
    try {
      await logoutAll()
    } catch (e) {
      setError(errorMessage(e))
      return
    }
    await logout().catch(() => undefined) // the server already ended every session; this clears the app's state
  }

  return (
    <div className="p-4">
      <div className="mx-auto max-w-3xl space-y-6">
        <PageHeader title="Contul meu" description="Datele contului, parola, dispozitivele conectate, aplicația pe telefon și datele tale." />
        {dialog}
        {error && <p className="text-sm text-destructive">{error}</p>}
        {!account && !error && <LoadingCards />}
        {account && (
          <>
            <Profile account={account} />
            <AppearanceSection />
            <GuideSection account={account} />
            <PasswordSection account={account} onChanged={() => void reloadSessions()} />
            {(account.role === 'ADMIN' || account.role === 'TEACHER') && <TwoFactorSection />}
            <SessionsSection sessions={sessions} reload={reloadSessions} onLogoutAll={() => void signOutEverywhere()} />
            <InstallAppSection />
            <DataSection email={account.email} />
            <EraseSection account={account} confirm={confirm} />
          </>
        )}
      </div>
    </div>
  )
}
