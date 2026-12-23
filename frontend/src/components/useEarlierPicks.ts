import { useState } from 'react'
import type { EarlierQuestionsTarget, getEarlierQuestions } from '@/lib/api'
import { anotherQuestion, PROPOSED } from '@/lib/earlierQuestions'
import { useEarlierQuestions } from '@/lib/queries'

/**
 * The older questions a homework will ask again at its end. The server proposes them; until the teacher changes
 * something the first three are ticked - or not, when the test has a time limit. `ids` = the ones to send (none when
 * unticked). A change belongs to one class and test: choosing another starts from its own proposal.
 */
export function useEarlierPicks(target: EarlierQuestionsTarget | null, load?: typeof getEarlierQuestions) {
  const { data, isError } = useEarlierQuestions(target, load)
  const [changed, setChanged] = useState<{ target: string; on: boolean; ids: number[] } | null>(null)
  const key = JSON.stringify(target)
  const questions = data?.questions ?? []
  const proposed = questions.slice(0, PROPOSED).map((q) => q.itemId)
  const mine = changed?.target === key ? changed : null
  const on = mine?.on ?? data?.timed === false
  const shown = (mine?.ids ?? proposed).flatMap((id) => questions.find((q) => q.itemId === id) ?? [])
  const shownIds = shown.map((q) => q.itemId)
  const change = (next: { on: boolean; ids: number[] }) => setChanged({ target: key, ...next })
  return {
    ids: on ? shownIds : [],
    on,
    shown,
    timed: data?.timed ?? false,
    failed: target !== null && isError,
    tick: (next: boolean) => change({ on: next, ids: shownIds }),
    /** What "Altă întrebare" would put in its place; null = nothing else to offer. */
    other: (itemId: number) => anotherQuestion(questions, shownIds, itemId),
    swap: (itemId: number, other: number) => change({ on, ids: shownIds.map((id) => (id === itemId ? other : id)) }),
    /** Without the last one there is nothing to add: unticked, with the proposal back in case it is ticked again. */
    remove: (itemId: number) => {
      const left = shownIds.filter((id) => id !== itemId)
      change(left.length > 0 ? { on, ids: left } : { on: false, ids: proposed })
    },
  }
}
