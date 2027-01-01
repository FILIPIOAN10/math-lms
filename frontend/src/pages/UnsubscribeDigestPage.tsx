import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { unsubscribeDigest } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { usePageTitle } from '@/lib/usePageTitle'

/**
 * Where the weekly summary email's "Nu mai vrei aceste emailuri?" link lands (`/dezabonare?token=…`). Opening it changes
 * nothing - mail scanners open links too - the button does; no session is needed, the signed link names the account.
 * The summary stays in the app; it can be switched back on in Contul meu.
 */
export function UnsubscribeDigestPage() {
  usePageTitle('Rezumatul săptămânal')
  const [params] = useSearchParams()
  const token = params.get('token')
  const [state, setState] = useState<'ask' | 'busy' | 'done'>('ask')
  const [error, setError] = useState<string | null>(null)

  async function stop() {
    if (!token) return
    setState('busy')
    setError(null)
    try {
      await unsubscribeDigest(token)
      setState('done')
    } catch (e) {
      setError(errorMessage(e))
      setState('ask')
    }
  }

  const [title, description] = !token
    ? ['Link invalid', 'Deschide linkul exact cum a venit în email.']
    : state === 'done'
      ? ['Gata, nu mai primești emailul', 'Rezumatul rămâne în aplicație. Îl poți porni din nou din Contul meu.']
      : ['Oprești emailul de luni?', 'Nu mai primești pe email rezumatul săptămânii. În aplicație îl vezi în continuare.']

  return (
    <div className="flex min-h-screen items-center justify-center paper-grid p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle className="text-2xl"><h1>{title}</h1></CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {token && state !== 'done' && (
            <Button onClick={stop} disabled={state === 'busy'}>
              {state === 'busy' ? 'Se oprește...' : 'Oprește emailul'}
            </Button>
          )}
          <Link to="/" className={buttonVariants({ variant: 'outline' })}>Mergi în aplicație</Link>
        </CardContent>
      </Card>
    </div>
  )
}
