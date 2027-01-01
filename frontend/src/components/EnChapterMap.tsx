import { Link } from 'react-router-dom'
import { MasteryLegend } from '@/components/MasteryLegend'
import type { EnChapterMastery } from '@/lib/api'
import { EN_AREAS } from '@/lib/enChapters'
import { MASTERY_LABELS, masteryLevel, masteryTones } from '@/lib/mastery'
import { cn } from '@/lib/utils'

const TILE = 'flex h-full min-h-20 flex-col justify-between gap-1 rounded-lg p-2.5 text-sm'

/**
 * The student's whole EN syllabus on one page: a tile per chapter, algebra then geometry, in the colour of its level.
 * The level is also written on the tile. A chapter with a lesson opens it; one not met yet stays pale.
 */
export function EnChapterMap({ rows }: { rows: EnChapterMastery[] }) {
  const tones = masteryTones('student')
  return (
    <div data-testid="en-chapter-map" className="space-y-4">
      {EN_AREAS.map((area) => {
        const list = rows.filter((r) => r.area === area.value)
        if (list.length === 0) return null
        return (
          <div key={area.value} role="group" aria-label={`Harta: ${area.label}`} className="space-y-2">
            <h3 className="font-medium">{area.label}</h3>
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
              {list.map((row) => {
                const level = masteryLevel(row.percent)
                const text = (
                  <>
                    <span className="line-clamp-2 leading-snug font-medium">{row.title}</span>
                    <span className="text-xs">{row.percent === null ? MASTERY_LABELS.none : `${row.percent}% · ${MASTERY_LABELS[level]}`}</span>
                  </>
                )
                return (
                  <li key={row.chapterId} data-level={level}>
                    {row.ready ? (
                      <Link to={`/capitole/${row.chapterId}`} title={row.title}
                            className={cn(TILE, tones[level], 'hover-lift outline-none focus-visible:ring-3 focus-visible:ring-ring/50')}>
                        {text}
                      </Link>
                    ) : <div title={row.title} className={cn(TILE, tones[level])}>{text}</div>}
                  </li>
                )
              })}
            </ul>
          </div>
        )
      })}
      <MasteryLegend audience="student" />
    </div>
  )
}
