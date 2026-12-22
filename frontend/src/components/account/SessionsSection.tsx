import { useState } from 'react'
import { LoadFailed } from '@/components/LoadFailed'
import { LoadingRows } from '@/components/LoadingCards'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { HomeSection } from '@/components/home/HomeBits'
import { revokeSession, type DeviceSession } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { formatDate } from '@/lib/format'

export function SessionsSection({ sessions, failed, signingOut, reload, onLogoutAll }: {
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
