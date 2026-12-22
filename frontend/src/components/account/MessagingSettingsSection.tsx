import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { HomeSection } from '@/components/home/HomeBits'
import { saveMessagingSettings, type MessagingSettings } from '@/lib/api'
import { useMessagingSettings } from '@/lib/queries'
import { useAppQueryClient } from '@/lib/queryClient'
import { queryKeys } from '@/lib/queryKeys'
import { okText } from './Field'

export function MessagingSettingsSection() {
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
