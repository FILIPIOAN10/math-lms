import { useEffect, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AuthLayout } from '@/components/AuthLayout'
import { PrivacyLink } from '@/components/consent/ConsentPoints'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { PasswordInput } from '@/components/PasswordInput'
import { Label } from '@/components/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useAuth } from '@/context/AuthContext'
import { ApiError } from '@/lib/api'
import { clearSignOutNotice, readSignOutNotice, type SignOutNotice } from '@/lib/idleSession'
import { readLoginMethod, saveLoginMethod } from '@/lib/loginMethod'
import { roCount } from '@/lib/format'
import { usePageTitle } from '@/lib/usePageTitle'

/** Turns a failed login into a message that is safe to show the user. */
function loginErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) {
      return 'Email sau parolă greșite.'
    }
    if (error.status === 429) {
      const seconds = Number(error.headers?.get('Retry-After')) // wrong passwords close it for more than a minute
      const wait = seconds > 60 ? roCount(Math.ceil(seconds / 60), 'minut', 'minute') : 'un minut'
      return `Prea multe încercări. Așteaptă ${wait} și încearcă din nou.`
    }
    if (error.status === 403) {
      switch (error.body) {
        case 'EMAIL_NOT_VERIFIED':
        case 'PENDING_VERIFICATION':
          return 'Confirmă-ți adresa de email înainte de a te conecta.'
        case 'PENDING_APPROVAL':
          return 'Contul tău așteaptă aprobarea unui administrator.'
        case 'REJECTED':
          return 'Contul tău a fost respins. Contactează administratorul.'
        default:
          return 'Contul tău nu este activ încă.'
      }
    }
  }
  return 'A apărut o eroare. Încearcă din nou.'
}

/** Why the session ended without the person asking, said once on the sign-in page that follows. */
const SIGN_OUT_NOTICES: Record<SignOutNotice, string> = {
  idle: 'Te-am deconectat pentru că nu ai folosit aplicația o oră. Conectează-te din nou ca să continui.',
  ended: 'Sesiunea s-a încheiat. Conectează-te din nou ca să continui.',
}

/** Why Google sent the visitor back here (?error=…): a fixed code from the server, never repeated as it stands. */
function googleRefusal(code: string | null): string | null {
  switch (code) {
    case null:
      return null
    case 'no_account':
      return 'Nu există un cont pentru acest email Google.'
    case 'invite_unavailable':
      return 'Linkul de invitație nu mai e valabil. Cere-i profesorului unul nou.'
    case 'email_not_verified':
      return 'Google nu a confirmat încă acest email. Confirmă-l în contul tău Google, apoi încearcă din nou.'
    case 'access_denied':
      return 'Ai anulat conectarea cu Google. Poți încerca din nou.'
    default:
      return 'Conectarea cu Google nu a reușit. Încearcă din nou.'
  }
}

function GoogleTab({ refusal }: { refusal: string | null }) {
  function signInWithGoogle() {
    saveLoginMethod('google')
    window.location.href = '/oauth2/authorization/google'
  }

  return (
    <div className="flex flex-col gap-3">
      {refusal && (
        <p role="alert" className="text-sm text-destructive">
          {refusal}
        </p>
      )}
      <Button className="w-full" onClick={signInWithGoogle}>
        Continuă cu Google
      </Button>
      <p className="text-center text-xs text-muted-foreground">
        Emailul e deja verificat de Google.
      </p>
    </div>
  )
}

/**
 * F8: the second step, after the password (or after Google, which lands on /login?step=2fa). Takes the 6-digit code
 * from the authenticator app, or one of the recovery codes. A 401 means the half-done sign-in is gone (5 minutes,
 * or too many tries): back to the start.
 */
function TwoFactorStep({ onRestart }: { onRestart: () => void }) {
  const { verifyTwoFactor } = useAuth()
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      await verifyTwoFactor(code.trim())
      // On success the AuthProvider sets the user and the router redirects.
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setError(err.body || 'Conectarea a expirat. Conectează-te din nou.')
        setCode('')
      } else if (err instanceof ApiError && err.status === 400) {
        setError('Codul nu se potrivește. Încearcă codul nou din aplicație.')
      } else {
        setError(loginErrorMessage(err))
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={handleSubmit} noValidate data-testid="two-factor-step">
      <p className="text-sm text-muted-foreground">
        Deschide aplicația de autentificare (Google Authenticator, Microsoft Authenticator…) și scrie codul de 6 cifre
        pentru Math LMS. Fără telefon? Folosește unul dintre codurile de recuperare.
      </p>
      <div className="flex flex-col gap-2">
        <Label htmlFor="two-factor-code">Codul din aplicație</Label>
        <Input
          id="two-factor-code"
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          required
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" className="w-full" disabled={submitting || code.trim() === ''}>
        {submitting ? 'Se verifică…' : 'Continuă'}
      </Button>
      <Button type="button" variant="ghost" className="w-full" onClick={onRestart}>
        Înapoi la conectare
      </Button>
    </form>
  )
}

function PasswordTab({ onNeedCode }: { onNeedCode: () => void }) {
  const { login } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      const user = await login(email, password)
      saveLoginMethod('password')
      // On success the AuthProvider sets the user and the router redirects; null = the authenticator code is next.
      if (user === null) onNeedCode()
    } catch (err) {
      setError(loginErrorMessage(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={handleSubmit} noValidate>
      <div className="flex flex-col gap-2">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </div>
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <Label htmlFor="password">Parolă</Label>
          <Link
            to="/forgot-password"
            className="text-xs text-muted-foreground underline-offset-4 hover:underline"
          >
            Ai uitat parola?
          </Link>
        </div>
        <PasswordInput
          id="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </div>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      <Button type="submit" className="w-full" disabled={submitting}>
        {submitting ? 'Se conectează…' : 'Conectează-te'}
      </Button>
    </form>
  )
}

export function LoginPage() {
  usePageTitle('Autentificare')
  const [searchParams, setSearchParams] = useSearchParams()
  // Google sends a sign-in that still needs its code here with ?step=2fa; the password tab switches to it itself.
  const [needCode, setNeedCode] = useState(searchParams.get('step') === '2fa')
  const refusal = googleRefusal(searchParams.get('error'))
  const [signOutNotice] = useState(readSignOutNotice)
  useEffect(() => clearSignOutNotice(), [])

  function restart() {
    setNeedCode(false)
    setSearchParams({}, { replace: true })
  }

  return (
    <AuthLayout>
      <Card className="w-full max-w-sm">
        <CardHeader className="text-center">
          <CardTitle className="text-2xl">Math LMS</CardTitle>
          <CardDescription>
            {needCode ? 'Autentificare în doi pași' : 'Autentifică-te ca să continui'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {needCode ? <TwoFactorStep onRestart={restart} /> : (
            <>
              {signOutNotice && (
                <p role="status" className="mb-4 rounded-md bg-muted px-3 py-2 text-sm">
                  {SIGN_OUT_NOTICES[signOutNotice]}
                </p>
              )}
              <Tabs defaultValue={refusal ? 'google' : readLoginMethod()}>
                <TabsList>
                  <TabsTrigger value="google">Google</TabsTrigger>
                  <TabsTrigger value="password">Email și parolă</TabsTrigger>
                </TabsList>
                <TabsContent value="google">
                  <GoogleTab refusal={refusal} />
                </TabsContent>
                <TabsContent value="password">
                  <PasswordTab onNeedCode={() => setNeedCode(true)} />
                </TabsContent>
              </Tabs>
              {/* Accounts come from invitations: without this line a newcomer has nowhere to go from here. */}
              <p data-testid="no-account" className="mt-4 text-center text-xs text-muted-foreground">
                Nu ai cont? Cere-i profesorului linkul de invitație.
              </p>
              <p className="mt-2 text-center text-xs"><PrivacyLink /></p>
            </>
          )}
        </CardContent>
      </Card>
    </AuthLayout>
  )
}
