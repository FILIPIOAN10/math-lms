import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { HomeSection } from '@/components/home/HomeBits'
import { changePassword, type Account } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { isPasswordTooLong, PASSWORD_TOO_LONG } from '@/lib/password'
import { Field, okText } from './Field'

export function PasswordSection({ account, onChanged }: { account: Account; onChanged: () => void }) {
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
    if (isPasswordTooLong(next)) {
      setError(PASSWORD_TOO_LONG)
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
