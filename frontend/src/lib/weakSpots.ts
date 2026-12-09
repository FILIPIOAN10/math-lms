import { type WeakSpot } from '@/lib/api'
import { formatGain } from '@/lib/enPrediction'
import { roCount } from '@/lib/format'

/** From this many days since the last answer, a chapter counts as left aside. */
const STALE_DAYS = 30

/** Who reads the reason: the student ("Ai 33%…") or the teacher about the student ("Are 33%…"). */
export type ReasonVoice = 'student' | 'teacher'

/**
 * What a chapter is worth at the EN: "+0,8 la nota estimată" - why the list puts it where it is (the app's one
 * "start here" order: the biggest rise of the estimate first). Null for a chapter not on the paper.
 */
export function weakSpotGain(spot: WeakSpot): string | null {
  return spot.gradeGain && spot.gradeGain > 0 ? `${formatGain(spot.gradeGain)} la nota estimată` : null
}

/** Why a chapter is on the „La ce stau prost?” list, in a sentence or a few, from the numbers only. */
export function weakSpotReason(spot: WeakSpot, now: Date = new Date(), voice: ReasonVoice = 'student'): string {
  const you = voice === 'student'
  const parts = [`${you ? 'Ai' : 'Are'} ${spot.percent}% din puncte, din ${roCount(spot.questions, 'întrebare', 'întrebări')}.`]
  if (spot.recentWrong > 0) {
    parts.push(`În ultimele 2 săptămâni ${you ? 'ai' : 'a'} greșit ${spot.recentWrong} din ${spot.recentAnswered}.`)
  }
  if (spot.sureWrong > 0) {
    parts.push(`${spot.sureWrong === 1 ? 'O dată' : `De ${spot.sureWrong} ori`} ${you ? 'ai' : 'a'} zis „Știu sigur” și era greșit.`)
  }
  if (spot.lastAnsweredAt) {
    const days = Math.floor((now.getTime() - new Date(spot.lastAnsweredAt).getTime()) / 86_400_000)
    if (days >= STALE_DAYS) parts.push(`Nu ${you ? 'ai' : 'a'} mai lucrat la el de ${roCount(days, 'zi', 'zile')}.`)
  }
  return parts.join(' ')
}
