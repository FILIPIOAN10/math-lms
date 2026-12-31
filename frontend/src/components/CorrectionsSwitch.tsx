import { useState } from 'react'
import { getCorrectionsSwitch, setCorrectionsSwitch, type CorrectionsSetting } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { useCorrectionsSwitch } from '@/lib/queries'
import { useAppQueryClient } from '@/lib/queryClient'
import { queryKeys } from '@/lib/queryKeys'

/**
 * „Corecturi pentru puncte” on a test: whether its students may put their wrong answers right after the grade. Shows
 * nothing until the switch is loaded. A test open for practice gives its answers away, so there it is only explained.
 */
export function CorrectionsSwitch({ quizId }: { quizId: number }) {
  const client = useAppQueryClient()
  const setting = useCorrectionsSwitch(quizId, getCorrectionsSwitch).data
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (setting === undefined) return null
  const { enabled: on, practiceAllowed } = setting

  async function change(next: boolean) {
    setBusy(true)
    setError(null)
    try {
      client.setQueryData<CorrectionsSetting>(queryKeys.quizzes.corrections(quizId), await setCorrectionsSwitch(quizId, next))
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <fieldset data-testid="corrections-switch" className="space-y-1 rounded-lg border p-3 text-sm">
      <legend className="px-1 font-medium">Corecturi pentru puncte</legend>
      <label className="flex min-h-11 items-center gap-2">
        <input type="checkbox" className="size-4" checked={on} disabled={busy || (practiceAllowed && !on)}
               onChange={(e) => void change(e.target.checked)} />
        Elevii își pot corecta greșelile după notă
      </label>
      <p className="text-xs text-muted-foreground">
        {practiceAllowed
          ? 'Nu merge cât timp testul e deschis la exersare: acolo elevii văd răspunsurile.'
          : `O singură încercare la fiecare grilă sau întrebare numerică greșită, după ultima încercare la test. Un răspuns
             bun aduce jumătate din punctele pierdute, scrise lângă notă; nota nu se schimbă. Până încearcă, elevul nu
             vede răspunsul corect. Pornește-le înainte de test: cine a văzut deja răspunsurile le știe.`}
      </p>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    </fieldset>
  )
}
