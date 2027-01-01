import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { HomeSection } from '@/components/home/HomeBits'
import { deletePushDevice, saveNotificationPreferences, type NotificationType, type PushPreferences } from '@/lib/api'
import { selectClass } from '@/lib/formClasses'
import { formatDate } from '@/lib/format'
import { currentPermission, pushSupported, subscribePush } from '@/lib/push'
import { isAppleMobile, isStandalone } from '@/lib/pwa'
import { usePushAvailable, usePushSettings, type PushSettingsData } from '@/lib/queries'
import { useAppQueryClient } from '@/lib/queryClient'
import { queryKeys } from '@/lib/queryKeys'
import { cn } from '@/lib/utils'
import { okText } from './Field'

/** Every kind the server knows: one without a name here does not compile. */
const PUSH_LABELS: Record<NotificationType, string> = {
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
  SIMULATION_BANK_SHORT: 'Prea puține întrebări pentru o simulare EN',
  REPORT_READY: 'Rapoarte pentru ședință',
  CONSENT: 'Acordul părintelui',
  STUDY_REMINDER: 'Ora mea de exersat',
  FEEDBACK_REPLY: 'Răspunsuri la mesajele mele',
  FEEDBACK_NEW: 'Mesaje despre ce nu merge',
}

/** Every half hour a student may pick for the daily reminder, 06:00 to 23:30. */
const REMINDER_TIMES = Array.from({ length: 36 }, (_, i) =>
  `${String(6 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 === 0 ? '00' : '30'}`)

export function PushSettingsSection({ student = false }: { student?: boolean }) {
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

  async function changeReminder(time: string) {
    const kept = settings.data?.preferences
    if (!kept) return
    setBusy(true)
    setError(null)
    setMessage(null)
    try {
      const updated = await saveNotificationPreferences({ ...kept, studyReminderAt: time || null })
      saved({ preferences: updated })
      setPreferences((typed) => (typed ? { ...typed, studyReminderAt: updated.studyReminderAt } : typed))
      setMessage(updated.studyReminderAt
        ? `Îți amintim zilnic la ${updated.studyReminderAt}, dacă n-ai recapitulat încă.`
        : 'Nu îți mai amintim să exersezi.')
    } catch {
      setError('Nu am putut salva ora de exersat.')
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
          {preferences && student && (
            <label className="flex flex-wrap items-center gap-2">
              <span className="font-medium">Amintește-mi să exersez la</span>
              <select
                className={cn(selectClass, 'w-auto')}
                value={preferences.studyReminderAt ?? ''}
                disabled={busy}
                onChange={(event) => void changeReminder(event.target.value)}
              >
                <option value="">Fără</option>
                {[...new Set([...REMINDER_TIMES, ...(preferences.studyReminderAt ? [preferences.studyReminderAt] : [])])].sort().map((time) => (
                  <option key={time} value={time}>{time}</option>
                ))}
              </select>
            </label>
          )}
          {preferences && (
            <>
              <fieldset disabled={busy} className="grid gap-2 sm:grid-cols-2">
                <legend className="mb-2 font-medium">Primește notificări push pentru</legend>
                {Object.entries(preferences.types).map(([type, enabled]) => (
                  <label key={type} className="flex min-h-10 items-center gap-2 rounded-md border px-3">
                    <input type="checkbox" checked={enabled} onChange={(event) => void changeType(type, event.target.checked)} />
                    {PUSH_LABELS[type as NotificationType] ?? type}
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
