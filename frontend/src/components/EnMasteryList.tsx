import { Link } from 'react-router-dom'
import { MasteryLegend } from '@/components/MasteryLegend'
import { type EnChapterMastery } from '@/lib/api'
import { EN_AREAS } from '@/lib/enChapters'
import { roCount } from '@/lib/format'
import { MASTERY_LABELS, masteryBars, masteryCounts, masteryLevel, masteryTones, type MasteryAudience } from '@/lib/mastery'
import { cn } from '@/lib/utils'

/** A chapter's name, linked to its page when the page has something on it. */
function ChapterName({ row, showCode }: { row: EnChapterMastery; showCode: boolean }) {
  const name = (
    <>
      {showCode && <span className="mr-1 font-mono text-xs text-muted-foreground">{row.code}</span>} {row.title}
    </>
  )
  return row.ready
    ? <Link to={`/capitole/${row.chapterId}`} className="min-w-0 truncate font-medium hover:underline">{name}</Link>
    : <span className="min-w-0 truncate font-medium">{name}</span>
}

/**
 * The student's own summary over the map: how many chapters are mastered, and one bar split by level (green, amber,
 * indigo) - the whole picture before the chapter list. The counts are written out; the bar is decoration.
 */
function MasterySummary({ rows }: { rows: EnChapterMastery[] }) {
  const counts = masteryCounts(rows.map((r) => r.percent))
  const bars = masteryBars('student')
  const parts = (['high', 'mid', 'low'] as const).filter((level) => counts[level] > 0)
  return (
    <div data-testid="en-mastery-summary" className="space-y-2">
      {/* Nothing mastered yet: no big zero - the count of chapters already started, and where to begin. */}
      {counts.high > 0 ? (
        <p className="text-sm">
          <span className="text-2xl font-semibold tabular-nums">{counts.high}</span>
          <span className="text-muted-foreground"> din {counts.total} capitole stăpânite</span>
        </p>
      ) : (
        <p className="text-sm">
          <span className="font-semibold">Ai început {roCount(counts.total, 'capitol', 'capitole')}.</span>{' '}
          <span className="text-muted-foreground">Primul stăpânit vine din exersare — pornește de la „La ce stau prost?”.</span>
        </p>
      )}
      <div aria-hidden="true" className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-muted">
        {parts.map((level) => (
          <span key={level} className={cn('h-full first:rounded-l-full last:rounded-r-full', bars[level])}
                style={{ width: `${(100 * counts[level]) / counts.total}%` }} />
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        {MASTERY_LABELS.high}: {counts.high} · {MASTERY_LABELS.mid}: {counts.mid} · {MASTERY_LABELS.low}: {counts.low}
      </p>
    </div>
  )
}

/**
 * One student's level in each EN chapter they have met (their own page, their parent's, the teacher's view of them):
 * algebra and geometry with a bar each. Chapters not met yet are left out. It names no "start here" chapters of its
 * own: every page that shows it also shows the one weak-spot list (WeakSpotsSection, StudentFocusCard, the parent's
 * "De lucrat acum"), so two boxes never disagree.
 * `showCodes` is off for a parent: "A3" means something to whoever works with the EN paper, not to them.
 * `audience` student = the student's own page: a summary on top, and the low level in indigo rather than red (see
 * MasteryAudience).
 */
export function EnMasteryList({ rows, showCodes = true, audience = 'staff' }: {
  rows: EnChapterMastery[]
  showCodes?: boolean
  audience?: MasteryAudience
}) {
  const own = audience === 'student'
  const tones = masteryTones(audience)
  const bars = masteryBars(audience)
  const met = rows.filter((r) => r.questions > 0 && r.percent !== null)
  if (met.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Încă nicio întrebare de EN notată. Harta apare după primul test EN corectat.
      </p>
    )
  }
  return (
    <div className="space-y-4">
      {own && <MasterySummary rows={met} />}
      {EN_AREAS.map((area) => {
        const list = met.filter((r) => r.area === area.value)
        if (list.length === 0) return null
        return (
          <div key={area.value} role="group" aria-label={area.label} className="space-y-2">
            <h3 className="text-sm font-medium text-muted-foreground">{area.label}</h3>
            <ul className="space-y-2">
              {list.map((row) => {
                const level = masteryLevel(row.percent)
                return (
                  <li key={row.chapterId} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 text-sm" data-testid="en-mastery-row">
                    <ChapterName row={row} showCode={showCodes} />
                    <span className={`rounded-md px-2 py-0.5 text-xs font-medium ${tones[level]}`}>
                      {`${row.percent}% · ${MASTERY_LABELS[level]}`}
                    </span>
                    <span className="col-span-2 flex items-center gap-2">
                      <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                        <span className={`block h-full rounded-full ${bars[level]}`} style={{ width: `${row.percent ?? 0}%` }} />
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {row.earned} / {row.possible} p · {roCount(row.questions, 'întrebare', 'întrebări')}
                      </span>
                    </span>
                  </li>
                )
              })}
            </ul>
          </div>
        )
      })}
      <MasteryLegend audience={audience} />
    </div>
  )
}
