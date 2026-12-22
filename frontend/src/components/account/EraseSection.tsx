import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { HomeSection } from '@/components/home/HomeBits'
import type { useConfirm } from '@/components/useConfirm'
import { ApiError, requestAccountErasure, type Account } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { Field, okText } from './Field'

export function EraseSection({ account, confirm }: {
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
