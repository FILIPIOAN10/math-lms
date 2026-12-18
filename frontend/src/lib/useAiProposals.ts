import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ApiError, getAiGradingSettings, getAiProposals, requestAiProposal, type AiProposal } from '@/lib/api'
import { errorMessage } from '@/lib/errors'

/**
 * The AI's grade proposals for the paper open on the grading page, by question, when the server has them switched on.
 * Loaded once, then again every `pollMs` while the AI is still working on some. A failed load says so and retries by
 * itself (at most three times, never after a refusal); `refreshProposals` ("Reîncearcă", a new request) starts it
 * again. A proposal the teacher asks for that fails goes to `onError`, unless they have moved to another paper.
 */
export function useAiProposals(paperId: number | null, pollMs: number, onError: (message: string) => void) {
  const [aiOn, setAiOn] = useState(false)
  const [proposals, setProposals] = useState<Record<number, AiProposal>>({})
  useEffect(() => {
    getAiGradingSettings()
      .then((s) => setAiOn(s.enabled))
      .catch(() => undefined) // no proposals shown, grading works as before
  }, [])
  // The paper on screen now, for an answer that comes back after the teacher moved on.
  const openPaper = useRef<number | null>(null)
  useLayoutEffect(() => {
    openPaper.current = paperId
  })
  const [pollTick, setPollTick] = useState(0)
  // A failed load, kept with the round it failed in: another paper or a new round starts with no error.
  const round = `${aiOn}:${paperId}:${pollMs}:${pollTick}`
  const [failed, setFailed] = useState<{ round: string; message: string } | null>(null)
  const proposalError = failed?.round === round ? failed.message : null
  useEffect(() => {
    if (!aiOn || paperId === null) return
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let failures = 0
    async function load() {
      try {
        const list = await getAiProposals(paperId!)
        if (cancelled) return
        failures = 0
        setFailed(null)
        setProposals(Object.fromEntries(list.map((p) => [p.itemId, p])))
        if (list.some((p) => p.status === 'QUEUED' || p.status === 'RUNNING')) timer = setTimeout(() => void load(), pollMs)
      } catch (e) {
        if (cancelled) return
        setFailed({ round, message: `Propunerile AI nu s-au încărcat. ${errorMessage(e)}` })
        failures += 1
        const refused = e instanceof ApiError && e.status >= 400 && e.status < 500
        if (!refused && failures < 3) timer = setTimeout(() => void load(), pollMs)
      }
    }
    void load()
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [aiOn, paperId, pollMs, pollTick, round])

  async function askAi(itemId: number) {
    if (paperId === null) return
    const asked = paperId
    try {
      const queued = await requestAiProposal(asked, itemId)
      // Two papers of a test share their questions: the answer must not land on the paper opened meanwhile.
      if (openPaper.current !== asked) return
      setProposals((all) => ({ ...all, [itemId]: queued }))
      setPollTick((t) => t + 1) // follow it until the AI is done
    } catch (e) {
      if (openPaper.current === asked) onError(errorMessage(e))
    }
  }

  return {
    aiOn,
    proposals,
    proposalError,
    askAi,
    /** Loads them again: "Reîncearcă", or proposals the AI was just asked for. */
    refreshProposals: () => setPollTick((t) => t + 1),
    /** Forgets them: another paper is open. */
    clearProposals: () => setProposals({}),
  }
}
