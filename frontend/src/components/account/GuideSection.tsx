import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { HomeSection } from '@/components/home/HomeBits'
import { WhatsNewDialog } from '@/components/WhatsNewDialog'
import { useAuth } from '@/context/AuthContext'
import { resetTour, setWeeklyDigest, type Account, type Role } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { useAppQueryClient } from '@/lib/queryClient'
import { queryKeys } from '@/lib/queryKeys'
import { markNewsRead } from '@/lib/whatsNew'

/**
 * A + C: the weekly summary email (students and parents; the in-app summary stays either way) and the guided tour
 * once more.
 */
export function GuideSection({ account }: { account: Account }) {
  const { refreshUser } = useAuth()
  const navigate = useNavigate()
  const client = useAppQueryClient()
  const [digest, setDigest] = useState(account.weeklyDigestEnabled !== false)
  const [news, setNews] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const role = account.role
  const teaches = account.role === 'TEACHER' || account.role === 'ADMIN'
  const withDigest = account.role === 'STUDENT' || account.role === 'PARENT' || teaches

  function showNews(role: Role) {
    markNewsRead(role)
    setNews(true)
  }

  async function toggle(on: boolean) {
    setError(null)
    setDigest(on)
    try {
      await setWeeklyDigest(on)
      // coming back to this page shows the switch as saved, not as the account was first read
      client.setQueryData<Account>(queryKeys.account.me(), (old) => (old ? { ...old, weeklyDigestEnabled: on } : old))
    } catch (e) {
      setDigest(!on)
      setError(errorMessage(e))
    }
  }

  async function tourAgain() {
    setError(null)
    try {
      await resetTour()
      await refreshUser()
      navigate('/')
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  return (
    <HomeSection title="Ghid și rezumat">
      <Card>
        <CardContent className="space-y-3 py-4 text-sm">
          {withDigest && (
            <label className="flex min-h-11 cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                className="mt-1 size-4"
                checked={digest}
                onChange={(e) => void toggle(e.target.checked)}
                data-testid="digest-email-toggle"
              />
              <span>
                <span className="block font-medium">Rezumatul săptămânii pe email</span>
                <span className="text-muted-foreground">
                  Lunea dimineața: {teaches ? 'ce a rămas de făcut la clasele tale.' : 'ce s-a lucrat în săptămâna dinainte.'} În
                  aplicație îl vezi oricum.
                </span>
              </span>
            </label>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-muted-foreground">Turul scurt prin meniu, ca la prima intrare.</p>
            <Button variant="outline" size="sm" onClick={() => void tourAgain()}>Arată din nou turul</Button>
          </div>
          {role && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-muted-foreground">Ce s-a schimbat în aplicație în ultima vreme.</p>
              <Button variant="outline" size="sm" onClick={() => showNews(role)}>Ce e nou</Button>
              <WhatsNewDialog role={role} open={news} onClose={() => setNews(false)} />
            </div>
          )}
          {error && <p role="alert" className="text-destructive">{error}</p>}
        </CardContent>
      </Card>
    </HomeSection>
  )
}
