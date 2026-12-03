import { useEffect, useState } from 'react'
import { BellRing } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { getPushPublicKey, listNotifications } from '@/lib/api'
import { currentPermission, pushSupported, subscribePush } from '@/lib/push'
import { isAppleMobile, isStandalone } from '@/lib/pwa'

const DISMISSED_KEY = 'mathlms.push-opt-in-dismissed-at'
const HIDE_FOR_MS = 14 * 24 * 60 * 60 * 1000

function dismissedRecently(): boolean {
  try {
    const value = Number(localStorage.getItem(DISMISSED_KEY))
    return Number.isFinite(value) && Date.now() - value < HIDE_FOR_MS
  } catch {
    return false
  }
}

/** Ask only after the account has received a notification; a prior dismissal is remembered for two weeks. */
export function PushOptInCard() {
  const [visible, setVisible] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (dismissedRecently() || currentPermission() === 'denied') return
    let cancelled = false
    Promise.all([listNotifications(), getPushPublicKey()])
      .then(async ([notifications]) => {
        if (!notifications.length || !pushSupported()) return
        const registration = await navigator.serviceWorker.getRegistration()
        const current = await registration?.pushManager.getSubscription()
        if (!cancelled && !current) setVisible(true)
      })
      .catch(() => undefined)
    return () => { cancelled = true }
  }, [])

  if (!visible) return null

  function dismiss() {
    setVisible(false)
    try { localStorage.setItem(DISMISSED_KEY, String(Date.now())) } catch { /* optional preference */ }
  }

  async function enable() {
    setBusy(true)
    setError(null)
    try {
      await subscribePush()
      setVisible(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Nu am putut activa notificările.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card data-testid="push-opt-in-card">
      <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
        <div className="flex min-w-0 items-start gap-3">
          <BellRing aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
          <div>
            <p className="font-medium">Primește notificări pe telefon</p>
            {isAppleMobile() && !isStandalone() ? (
              <p className="text-sm text-muted-foreground">Pe iPhone: în Safari apasă Partajează → Adaugă pe ecranul principal, apoi deschide aplicația instalată și activează notificările.</p>
            ) : (
              <p className="text-sm text-muted-foreground">Află când o lucrare a fost corectată sau când ai ceva nou de făcut.</p>
            )}
            {error && <p role="alert" className="mt-1 text-sm text-destructive">{error}</p>}
          </div>
        </div>
        <span className="flex shrink-0 gap-2">
          {!isAppleMobile() || isStandalone() ? <Button size="sm" disabled={busy} onClick={() => void enable()}>Activează</Button> : null}
          <Button size="sm" variant="ghost" onClick={dismiss}>Nu acum</Button>
        </span>
      </CardContent>
    </Card>
  )
}
