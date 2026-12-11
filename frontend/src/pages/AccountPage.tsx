import { Page } from '@/components/Page'
import { useId, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { LoadFailed } from '@/components/LoadFailed'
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
  deletePushDevice,
  logoutAll,
  requestAccountErasure,
  requestMyData,
  resetTour,
  revokeSession,
  setWeeklyDigest,
  saveNotificationPreferences,
  saveMessagingSettings,
  type Account,
  type DeviceSession,
  type ExportOutcome,
  type PushPreferences,
  type MessagingSettings,
} from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { useAccount, useMessagingSettings, usePushAvailable, usePushSettings, useSessions, type PushSettingsData } from '@/lib/queries'
import { useAppQueryClient } from '@/lib/queryClient'
import { queryKeys } from '@/lib/queryKeys'
import { formatDate } from '@/lib/format'
import { roleLabel } from '@/lib/roles'
import { chooseTheme, readThemeChoice, type ThemeChoice } from '@/lib/theme'
import { chooseTextSize, readTextSize, type TextSize } from '@/lib/textSize'
import { LoadingCards } from '@/components/LoadingCards'
import { SpeechSettingsSection } from '@/components/SpeechSettingsSection'
import { currentPermission, pushSupported, subscribePush } from '@/lib/push'
import { isAppleMobile, isStandalone } from '@/lib/pwa'
import { LoadingRows } from '@/components/LoadingCards'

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

const PUSH_LABELS: Record<string, string> = {
  RESULT_READY: 'Rezultate corectate',
  ASSIGNMENT_NEW: 'Teme noi',
  ASSIGNMENT_DUE_SOON: 'Termene apropiate',
  SUBMISSION_RECEIVED: 'Lucrări de corectat',
  ACCOUNT_PENDING: 'Conturi în așteptarea aprobării',
  FOLLOWUP_ASSIGNED: 'Exerciții de continuare',
  BADGE_EARNED: 'Insigne',
  WEEKLY_DIGEST: 'Rezumatul săptămânii',
  ANNOUNCEMENT: 'Anunțuri',
  MESSAGE_RECEIVED: 'Mesaje noi',
  REPORT_READY: 'Rapoarte pentru ședință',
}

function PushSettingsSection() {
  const settings = usePushSettings()
  const client = useAppQueryClient()
  // the quiet hours being typed, until saved; otherwise what the server has
  const [draft, setPreferences] = useState<PushPreferences | null>(null)
  const preferences = draft ?? settings.data?.preferences ?? null
  const devices = settings.data?.devices ?? []
  const saved = (change: Partial<PushSettingsData>) =>
    client.setQueryData<PushSettingsData>(queryKeys.account.push(), (old) => (old ? { ...old, ...change } : old))
  const [supported] = useState(() => pushSupported())
  const available = usePushAvailable()
  const [permission, setPermission] = useState(() => currentPermission())
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [actionError, setError] = useState<string | null>(null)
  const error = actionError ?? (settings.isError && !settings.data ? 'Nu am putut încărca setările de notificare.' : null)
  const reload = async () => {
    const { error: failed } = await settings.refetch()
    if (failed) throw failed
  }

  async function activate() {
    setBusy(true)
    setError(null)
    setMessage(null)
    try {
      await subscribePush()
      setPermission(currentPermission())
      await reload()
      setMessage('Notificările push sunt active pe acest dispozitiv.')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Nu am putut activa notificările.')
    } finally {
      setBusy(false)
    }
  }

  async function changeType(type: string, value: boolean) {
    if (!preferences) return
    setBusy(true)
    setError(null)
    try {
      const updated = await saveNotificationPreferences({ ...preferences, types: { ...preferences.types, [type]: value } })
      saved({ preferences: updated })
      setPreferences(null)
    } catch {
      setError('Nu am putut salva preferința.')
    } finally {
      setBusy(false)
    }
  }

  async function saveQuietHours(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!preferences) return
    setBusy(true)
    setError(null)
    try {
      saved({ preferences: await saveNotificationPreferences(preferences) })
      setPreferences(null)
      setMessage('Orele de liniște au fost salvate.')
    } catch {
      setError('Nu am putut salva orele de liniște.')
    } finally {
      setBusy(false)
    }
  }

  async function removeDevice(id: number) {
    setBusy(true)
    setError(null)
    try {
      await deletePushDevice(id)
      saved({ devices: devices.filter((device) => device.id !== id) })
    } catch {
      setError('Nu am putut elimina dispozitivul.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <HomeSection title="Notificări">
      <Card>
        <CardContent className="space-y-4 py-4 text-sm">
          {error && <p role="alert" className="text-destructive">{error}</p>}
          {message && <p role="status" className={okText}>{message}</p>}
          {!available && <p className="text-muted-foreground">Notificările push nu sunt activate pe această instalare.</p>}
          {available && devices.length === 0 && supported && permission !== 'denied' && (
            <Button size="sm" disabled={busy} onClick={() => void activate()}>Activează pe acest dispozitiv</Button>
          )}
          {available && isAppleMobile() && !isStandalone() && (
            <p>Pe iPhone/iPad, instalează mai întâi Math LMS: în Safari apasă <strong>Partajează → Adaugă pe ecranul principal</strong>, apoi activează notificările din aplicația instalată.</p>
          )}
          {available && permission === 'denied' && <p className="text-muted-foreground">Permisiunea a fost refuzată în browser. O poți schimba din setările site-ului.</p>}
          {preferences && (
            <>
              <fieldset disabled={busy} className="grid gap-2 sm:grid-cols-2">
                <legend className="mb-2 font-medium">Primește notificări push pentru</legend>
                {Object.entries(preferences.types).map(([type, enabled]) => (
                  <label key={type} className="flex min-h-10 items-center gap-2 rounded-md border px-3">
                    <input type="checkbox" checked={enabled} onChange={(event) => void changeType(type, event.target.checked)} />
                    {PUSH_LABELS[type] ?? type}
                  </label>
                ))}
              </fieldset>
              <form onSubmit={(event) => void saveQuietHours(event)} className="flex flex-wrap items-end gap-3 border-t pt-3">
                <label className="grid gap-1">Ore de liniște, de la<Input type="time" value={preferences.quietFrom} onChange={(e) => setPreferences({ ...preferences, quietFrom: e.target.value })} /></label>
                <label className="grid gap-1">până la<Input type="time" value={preferences.quietTo} onChange={(e) => setPreferences({ ...preferences, quietTo: e.target.value })} /></label>
                <Button type="submit" size="sm" variant="outline" disabled={busy}>Salvează</Button>
                <span className="text-xs text-muted-foreground">Fus orar: București.</span>
              </form>
            </>
          )}
          <div className="border-t pt-3">
            <h3 className="mb-2 font-medium">Dispozitive abonate</h3>
            {devices.length === 0 && <p className="text-muted-foreground">Nu există dispozitive abonate.</p>}
            <ul className="space-y-2">
              {devices.map((device) => (
                <li key={device.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span>{device.userAgent?.slice(0, 100) || 'Browser'} · adăugat {formatDate(device.createdAt)}</span>
                  <Button size="sm" variant="ghost" disabled={busy} onClick={() => void removeDevice(device.id)}>Elimină</Button>
                </li>
              ))}
            </ul>
          </div>
        </CardContent>
      </Card>
    </HomeSection>
  )
}

function MessagingSettingsSection() {
  const stored = useMessagingSettings(true)
  const client = useAppQueryClient()
  // the boxes being changed, until saved; otherwise what the server has
  const [draft, setSettings] = useState<MessagingSettings | null>(null)
  const settings = draft ?? stored.data ?? null
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [actionError, setError] = useState<string | null>(null)
  const error = actionError ?? (stored.isError && !stored.data ? 'Nu am putut încărca setările mesajelor.' : null)

  async function save(event: FormEvent) {
    event.preventDefault()
    if (!settings) return
    setBusy(true)
    setError(null)
    try {
      client.setQueryData(queryKeys.account.messaging(), await saveMessagingSettings(settings))
      setSettings(null)
      setMessage('Setările mesajelor au fost salvate.')
    }
    catch { setError('Nu am putut salva setările mesajelor.') }
    finally { setBusy(false) }
  }

  if (!settings && !error) return null
  return (
    <HomeSection title="Mesaje de la părinți">
      <Card><CardContent className="space-y-3 py-4 text-sm">
        {error && <p role="alert" className="text-destructive">{error}</p>}
        {message && <p role="status" className={okText}>{message}</p>}
        {settings && <form onSubmit={(event) => void save(event)} className="space-y-3">
          <label className="flex items-start gap-2"><input type="checkbox" checked={settings.messagesFromParents} onChange={(event) => setSettings({ ...settings, messagesFromParents: event.target.checked })} /><span><span className="block font-medium">Primește mesaje de la părinți</span><span className="text-muted-foreground">Părinții copiilor din clasele tale pot începe conversații.</span></span></label>
          <label className="flex items-start gap-2"><input type="checkbox" checked={settings.parentsOfficeHoursOnly} disabled={!settings.messagesFromParents} onChange={(event) => setSettings({ ...settings, parentsOfficeHoursOnly: event.target.checked })} /><span><span className="block font-medium">Doar în zilele lucrătoare, 08:00–18:00</span><span className="text-muted-foreground">În afara programului, părinții pot citi conversațiile, dar nu pot trimite mesaje.</span></span></label>
          <label className="grid gap-1"><span className="font-medium">Notă pentru caseta de mesaje</span><Input maxLength={120} value={settings.officeHoursNote ?? ''} placeholder="Răspund în zilele lucrătoare, 8–18" onChange={(event) => setSettings({ ...settings, officeHoursNote: event.target.value })} /></label>
          <Button type="submit" size="sm" variant="outline" disabled={busy}>Salvează</Button>
        </form>}
      </CardContent></Card>
    </HomeSection>
  )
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
  const client = useAppQueryClient()
  const [digest, setDigest] = useState(account.weeklyDigestEnabled !== false)
  const [error, setError] = useState<string | null>(null)
  const withDigest = account.role === 'STUDENT' || account.role === 'PARENT'

  async function toggle(on: boolean) {
    setError(null)
    setDigest(on)
    try {
      await setWeeklyDigest(on)
      // coming back to this page shows the switch as saved, not as the account was first read
      client.setQueryData<Account>(queryKeys.account.me(), (old) => (old ? { ...old, weeklyDigestEnabled: on } : old))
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

function SessionsSection({ sessions, failed, signingOut, reload, onLogoutAll }: {
  sessions: DeviceSession[] | null
  failed: boolean
  signingOut: boolean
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
      action={<Button size="sm" variant="outline" onClick={onLogoutAll} disabled={signingOut}>Deconectează-te de peste tot</Button>}
    >
      <Card>
        <CardContent className="divide-y py-2">
          {failed ? (
            <LoadFailed onRetry={() => void reload()} />
          ) : sessions === null ? (
            <LoadingRows />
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
  const accountQuery = useAccount()
  const account = accountQuery.data ?? null
  const sessionsQuery = useSessions()
  const sessions = sessionsQuery.data ?? null
  const sessionsFailed = sessionsQuery.isError && !sessions
  const reloadSessions = async () => {
    await sessionsQuery.refetch()
  }
  const [actionError, setError] = useState<string | null>(null)
  const error = actionError ?? (accountQuery.isError && !account ? errorMessage(accountQuery.error) : null)

  const [signingOut, setSigningOut] = useState(false)
  async function signOutEverywhere() {
    if (signingOut) return
    const yes = await confirm({
      title: 'Te deconectezi de peste tot?',
      body: 'Toate dispozitivele, inclusiv acesta, vor trebui să se conecteze din nou.',
      confirmLabel: 'Deconectează-te',
    })
    if (!yes) return
    setSigningOut(true)
    try {
      await logoutAll()
    } catch (e) {
      setError(errorMessage(e))
      setSigningOut(false)
      return
    }
    await logout().catch(() => undefined) // the server already ended every session; this clears the app's state
  }

  return (
    <Page width="read">
      <PageHeader title="Contul meu" description="Datele contului, parola, dispozitivele conectate, aplicația pe telefon și datele tale." />
      {dialog}
      {error && <p className="text-sm text-destructive">{error}</p>}
      {!account && !error && <LoadingCards />}
      {account && (
        <>
          <Profile account={account} />
          <AppearanceSection />
          <SpeechSettingsSection />
          <GuideSection account={account} />
          <PushSettingsSection />
          {(account.role === 'TEACHER' || account.role === 'ADMIN') && <MessagingSettingsSection />}
          <PasswordSection account={account} onChanged={() => void reloadSessions()} />
          {(account.role === 'ADMIN' || account.role === 'TEACHER') && <TwoFactorSection />}
          <SessionsSection sessions={sessions} failed={sessionsFailed} signingOut={signingOut} reload={reloadSessions} onLogoutAll={() => void signOutEverywhere()} />
          <InstallAppSection />
          <DataSection email={account.email} />
          <EraseSection account={account} confirm={confirm} />
        </>
      )}
    </Page>
  )
}
