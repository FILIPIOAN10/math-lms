import { useState } from 'react'
import {
  getAutoProposals as getAutoProposalsRequest,
  setAutoProposals as setAutoProposalsRequest,
  type AutoProposals,
} from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { roCount } from '@/lib/format'
import { useAutoProposals } from '@/lib/queries'
import { useAppQueryClient } from '@/lib/queryClient'
import { queryKeys } from '@/lib/queryKeys'

/**
 * "Propuneri AI automate" for one test: when on, every hand-in asks the AI for grade proposals by itself; when off
 * (the default), the teacher asks per answer with "Cere propunere AI". Each proposal is a paid call to the strongest
 * model, so it is a choice per test. Turning it on also asks for the papers already waiting.
 */
export function AiAutoProposalsSwitch({
  quizId,
  onQueued,
  getAutoProposals = getAutoProposalsRequest,
  setAutoProposals = setAutoProposalsRequest,
}: {
  quizId: number
  /** Called after turning on queued some proposals, so the open paper can show them coming. */
  onQueued?: () => void
  getAutoProposals?: typeof getAutoProposalsRequest
  setAutoProposals?: typeof setAutoProposalsRequest
}) {
  const client = useAppQueryClient()
  // keyed by test; not loaded or not readable: no switch shown, "Cere propunere AI" still works
  const auto = useAutoProposals(quizId, getAutoProposals).data?.auto ?? null
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  if (auto === null) return null

  async function toggle(on: boolean) {
    setBusy(true)
    setError(null)
    setMessage(null)
    try {
      const result = await setAutoProposals(quizId, on)
      client.setQueryData<AutoProposals>(queryKeys.quizzes.autoProposals(quizId), result)
      if (on && result.queued > 0) {
        setMessage(`Cerute acum pentru ${roCount(result.queued, 'răspuns', 'răspunsuri')} care așteaptă nota.`)
        onQueued?.()
      }
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-1 text-sm">
      <label className="flex min-h-11 items-center gap-2">
        <input type="checkbox" className="size-4" checked={auto} disabled={busy}
               onChange={(e) => void toggle(e.target.checked)} />
        Propuneri AI automate la acest test
      </label>
      <p className="text-xs text-muted-foreground">
        {auto
          ? 'Fiecare lucrare predată primește singură propuneri AI (un apel plătit pe problemă).'
          : 'Oprit: ceri propunerea doar unde vrei, cu „Cere propunere AI”. Pornit, o primește fiecare lucrare predată.'}
      </p>
      {message && <p role="status" className="text-xs text-success-foreground">{message}</p>}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  )
}
