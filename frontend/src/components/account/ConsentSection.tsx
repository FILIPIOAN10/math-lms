import { useState } from 'react'
import { PrivacyLink, Tick } from '@/components/consent/ConsentPoints'
import { HomeSection } from '@/components/home/HomeBits'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import type { useConfirm } from '@/components/useConfirm'
import { useAuth } from '@/context/AuthContext'
import { changeMyAiConsent, withdrawMyConsent } from '@/lib/api'
import { aiSentence, asksAboutAi } from '@/lib/consent'
import { errorMessage } from '@/lib/errors'
import { formatDay } from '@/lib/format'
import { useMyConsent, usePrivacyInfo } from '@/lib/queries'

/**
 * „Contul meu”, for a student: who agreed to the account and since when, the separate agreement for the AI, and the way
 * to take both back. Not shown where the app does not ask for the agreement.
 */
export function ConsentSection({ confirm }: { confirm: ReturnType<typeof useConfirm>['confirm'] }) {
  const { refreshUser } = useAuth()
  const query = useMyConsent(true)
  const privacy = usePrivacyInfo().data ?? null
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const consent = query.data
  if (!consent || consent.state !== 'GIVEN') return null
  const own = consent.answeredBy === 'STUDENT'

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  async function withdraw() {
    const yes = await confirm({
      title: 'Îți retragi acordul?',
      body: `Contul se oprește imediat${own ? ', până la un acord nou' : ' și se deschide doar cu un răspuns nou de la părintele tău'}. `
        + 'Testele și notele tale nu se șterg: pentru asta folosește „Șterge contul”.',
      confirmLabel: 'Retrag acordul',
      destructive: true,
    })
    if (!yes) return
    await run(async () => {
      await withdrawMyConsent()
      await refreshUser() // the account is stopped now: the page's guard leads to /acord
    })
  }

  return (
    <HomeSection title="Acordul pentru cont">
      <Card>
        <CardContent className="space-y-3 py-4 text-sm">
          <p>
            {own ? 'Ți-ai dat acordul' : 'Părintele tău a fost de acord'} pe {formatDay(consent.answeredAt)}.{' '}
            <PrivacyLink>Ce date păstrăm și cine le vede</PrivacyLink>
          </p>
          {privacy && asksAboutAi(privacy) && (own || consent.ai) && (
            <Tick
              checked={consent.ai}
              disabled={busy}
              onChange={(ai) => void run(async () => {
                await changeMyAiConsent(ai)
                await query.refetch()
              })}
            >
              De acord și cu funcțiile AI.{' '}
              <span className="text-muted-foreground">
                {aiSentence(privacy, 'tale')}{own ? '' : ' Dacă debifezi, doar părintele tău poate fi de acord din nou.'}
              </span>
            </Tick>
          )}
          {error && <p role="alert" className="text-destructive">{error}</p>}
          <Button variant="outline" disabled={busy} onClick={() => void withdraw()}>Retrag acordul</Button>
        </CardContent>
      </Card>
    </HomeSection>
  )
}
