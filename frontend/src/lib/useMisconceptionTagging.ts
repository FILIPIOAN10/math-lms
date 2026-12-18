import { useCallback, useEffect, useState } from 'react'
import { createMisconception, getQuizMisconceptionTags, tagOption, type Misconception } from '@/lib/api'
import { useMisconceptionCatalogue } from '@/lib/queries'
import { useAppQueryClient } from '@/lib/queryClient'
import { queryKeys } from '@/lib/queryKeys'

/** The catalogue, the tags of some wrong options and how to change them: on a test's statistics or a paper. */
export interface MisconceptionTagging {
  catalogue: Misconception[]
  tags: Record<number, number>
  /** Tags `optionId` with `misconceptionId` (null untags); throws the server's refusal. */
  tag: (optionId: number, misconceptionId: number | null) => Promise<void>
  /** Adds an entry to the catalogue (the option's explanation as its name) and tags the option with it. */
  addAndTag: (optionId: number, name: string) => Promise<void>
}

/**
 * The catalogue (the cache the catalogue page shares) and how to tag a wrong option, around tags the caller keeps:
 * `onTagged` puts a new tag where it shows. Null until the catalogue is there, so the selects stay away without it;
 * `enabled` false does not ask for it.
 */
export function useOptionTagging(
  tags: Record<number, number>,
  onTagged: (optionId: number, misconceptionId: number | null) => void,
  enabled = true,
): MisconceptionTagging | null {
  const catalogue = useMisconceptionCatalogue(enabled).data
  const client = useAppQueryClient()

  const tag = useCallback(async (optionId: number, misconceptionId: number | null) => {
    await tagOption(optionId, misconceptionId)
    onTagged(optionId, misconceptionId)
  }, [onTagged])

  const addAndTag = useCallback(async (optionId: number, name: string) => {
    const created = await createMisconception({ name })
    // in every select at once, before the catalogue is asked for again
    client.setQueryData<Misconception[]>(queryKeys.misconceptions.catalogue(),
      (prev) => [...(prev ?? []), created].sort((a, b) => a.name.localeCompare(b.name, 'ro')))
    await tag(optionId, created.id)
  }, [client, tag])

  return catalogue === undefined ? null : { catalogue, tags, tag, addAndTag }
}

/** For a test's statistics: its options' tags, loaded once; null until they and the catalogue are there. */
export function useMisconceptionTagging(quizId: number): MisconceptionTagging | null {
  const [tags, setTags] = useState<Record<number, number> | null>(null)

  useEffect(() => {
    let cancelled = false
    getQuizMisconceptionTags(quizId)
      .then((quizTags) => {
        if (!cancelled) setTags(Object.fromEntries(quizTags.map((t) => [t.optionId, t.misconceptionId])))
      })
      .catch(() => undefined) // an extra: the page says nothing when it is missing
    return () => {
      cancelled = true
    }
  }, [quizId])

  const tagged = useCallback((optionId: number, misconceptionId: number | null) => {
    setTags((prev) => {
      const next = { ...(prev ?? {}) }
      if (misconceptionId === null) delete next[optionId]
      else next[optionId] = misconceptionId
      return next
    })
  }, [])
  const tagging = useOptionTagging(tags ?? {}, tagged)
  return tags === null ? null : tagging
}
