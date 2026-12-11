import { useId, useState, type FormEvent } from 'react'
import { LoadFailed } from '@/components/LoadFailed'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { setEnExamDate } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { useEnExamDate } from '@/lib/queries'
import { useAppQueryClient } from '@/lib/queryClient'
import { queryKeys } from '@/lib/queryKeys'

/**
 * „Data EN" on the EN chapters page: the one exam date every student's plan counts down to, set once for the school
 * by an admin. Empty = no plans yet. A date that cannot be read shows nothing (the page works without it).
 */
export function EnExamDateCard() {
  const inputId = useId()
  const client = useAppQueryClient()
  const dateQuery = useEnExamDate()
  // null = no date set; undefined = not read yet
  const saved = dateQuery.data ?? null
  const loaded = dateQuery.data !== undefined
  const failed = dateQuery.isError && !dateQuery.isFetching
  // what the admin typed, over the saved date until it is saved (doc rule 6)
  const [draft, setDraft] = useState<string | null>(null)
  const value = draft ?? saved ?? ''
  const setValue = setDraft
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  async function save(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    setDone(false)
    try {
      const date = await setEnExamDate(value === '' ? null : value)
      client.setQueryData<string | null>(queryKeys.settings.enExamDate(), date)
      setDraft(null)
      setDone(true)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  if (failed) return <LoadFailed message="Data EN nu s-a încărcat." onRetry={() => void dateQuery.refetch()} />
  if (!loaded) return null

  return (
    <Card data-testid="en-exam-date">
      <CardContent className="space-y-2 py-4">
        <form onSubmit={save} className="flex flex-wrap items-end gap-2">
          <div className="space-y-1">
            <Label htmlFor={inputId}>Data EN</Label>
            <Input id={inputId} type="date" value={value} className="w-44" onChange={(e) => {
              setValue(e.target.value)
              setDone(false)
            }} />
          </div>
          <Button type="submit" variant="outline" disabled={busy || value === (saved ?? '')}>Salvează data</Button>
        </form>
        <p className="text-sm text-muted-foreground">
          {saved
            ? 'Planul fiecărui elev numără săptămânile până la această dată; ultimele trei sunt simulări.'
            : 'Fără dată, elevii nu au plan: alege ziua examenului ca să apară planurile.'}
        </p>
        {done && <p role="status" className="text-sm text-success-foreground">Salvat.</p>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </CardContent>
    </Card>
  )
}
