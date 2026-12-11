import { useCallback, useEffect, useState } from 'react'
import {
  createMisconception,
  getQuizMisconceptionTags,
  listMisconceptions,
  tagOption,
  type Misconception,
} from '@/lib/api'

/** The catalogue and the tags of one test's options, for its statistics page. Empty (no error) when not loaded. */
export interface MisconceptionTagging {
  catalogue: Misconception[]
  tags: Record<number, number>
  /** Tags `optionId` with `misconceptionId` (null untags); throws the server's refusal. */
  tag: (optionId: number, misconceptionId: number | null) => Promise<void>
  /** Adds an entry to the catalogue (the option's explanation as its name) and tags the option with it. */
  addAndTag: (optionId: number, name: string) => Promise<void>
}

/** Loads the catalogue and the test's tags once; the statistics work without them (the selects then stay away). */
export function useMisconceptionTagging(quizId: number): MisconceptionTagging | null {
  const [catalogue, setCatalogue] = useState<Misconception[] | null>(null)
  const [tags, setTags] = useState<Record<number, number>>({})

  useEffect(() => {
    let cancelled = false
    Promise.all([listMisconceptions(), getQuizMisconceptionTags(quizId)])
      .then(([list, quizTags]) => {
        if (cancelled) return
        setCatalogue(list)
        setTags(Object.fromEntries(quizTags.map((t) => [t.optionId, t.misconceptionId])))
      })
      .catch(() => undefined) // an extra: the page says nothing when it is missing
    return () => {
      cancelled = true
    }
  }, [quizId])

  const tag = useCallback(async (optionId: number, misconceptionId: number | null) => {
    await tagOption(optionId, misconceptionId)
    setTags((prev) => {
      const next = { ...prev }
      if (misconceptionId === null) delete next[optionId]
      else next[optionId] = misconceptionId
      return next
    })
  }, [])

  const addAndTag = useCallback(async (optionId: number, name: string) => {
    const created = await createMisconception({ name })
    setCatalogue((prev) => [...(prev ?? []), created].sort((a, b) => a.name.localeCompare(b.name, 'ro')))
    await tag(optionId, created.id)
  }, [tag])

  return catalogue === null ? null : { catalogue, tags, tag, addAndTag }
}
