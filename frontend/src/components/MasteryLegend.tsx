import { MASTERY_LABELS, masteryTones, type MasteryAudience, type MasteryLevel } from '@/lib/mastery'

const LEVELS: { level: MasteryLevel; range: string }[] = [
  { level: 'high', range: '80–100%' },
  { level: 'mid', range: '50–79%' },
  { level: 'low', range: 'sub 50%' },
  { level: 'none', range: 'nimic încă' },
]

/** What the colours mean - in the colours of whoever reads it (see MasteryAudience). */
export function MasteryLegend({ audience = 'staff' }: { audience?: MasteryAudience }) {
  const tones = masteryTones(audience)
  return (
    <p className="flex flex-wrap gap-2 text-xs" role="group" aria-label="Legendă">
      {LEVELS.map(({ level, range }) => (
        <span key={level} className={`rounded-md px-2 py-0.5 ${tones[level]}`}>
          {MASTERY_LABELS[level]} · {range}
        </span>
      ))}
    </p>
  )
}
