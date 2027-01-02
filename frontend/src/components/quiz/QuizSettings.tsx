import { CorrectionsSwitch } from '@/components/CorrectionsSwitch'
import { Fold } from '@/components/home/HomeBits'
import { ShuffleSwitches } from '@/components/ShuffleSwitches'
import type { CorrectionsSetting, ShuffleSettings } from '@/lib/api'
import { useCorrectionsSwitch, useShuffle } from '@/lib/queries'

function shuffleWords({ items, options }: ShuffleSettings): string {
  if (items && options) return 'întrebări și variante amestecate'
  if (items) return 'întrebări amestecate'
  return options ? 'variante amestecate' : 'aceeași ordine la toți'
}

const correctionsWords = ({ enabled }: CorrectionsSetting) =>
  enabled ? 'cu corecturi pentru puncte' : 'fără corecturi pentru puncte'

/**
 * What a test rarely changes for its students, on one folded line above its questions: the line says what each is set
 * to, so the teacher opens it only to change something. Nothing at all while neither could be loaded.
 */
export function QuizSettings({ quizId, shuffle, corrections }: {
  quizId: number
  /** There is something to shuffle: more than one question. */
  shuffle: boolean
  /** There is something to correct: a grilă or a numeric question. */
  corrections: boolean
}) {
  const order = useShuffle(quizId, undefined, shuffle).data
  const points = useCorrectionsSwitch(quizId, undefined, corrections).data
  const set = [shuffle && order && shuffleWords(order), corrections && points && correctionsWords(points)].filter(Boolean)
  if (set.length === 0) return null
  return (
    <Fold title="Setări pentru elevi" hint={set.join(' · ')} testId="student-settings">
      {shuffle && <ShuffleSwitches quizId={quizId} />}
      {corrections && <CorrectionsSwitch quizId={quizId} />}
    </Fold>
  )
}
