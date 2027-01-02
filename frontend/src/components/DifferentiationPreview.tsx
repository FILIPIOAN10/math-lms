import { type DifferentiationPreview as Preview } from '@/lib/api'
import { selectClass } from '@/lib/formClasses'
import { LEVEL_NAMES } from '@/lib/differentiation'

/**
 * 7.2: the students of the class by level, with what each level's set asks for and the warnings when the bank runs
 * short. Each student can be moved to another level ("Mută la nivelul…"); the teacher sees the levels, students never.
 */
export function DifferentiationPreview({ preview, onMove, disabled }: {
  preview: Preview
  onMove: (studentId: number, level: number) => void
  disabled?: boolean
}) {
  return (
    <div className="space-y-3" data-testid="differentiation-preview">
      <p className="text-sm" data-testid="differentiation-summary">
        {preview.levels.map((l) => `${LEVEL_NAMES[l.level]}: ${l.students}`).join(' · ')}
        <span className="text-muted-foreground"> · {preview.bank} întrebări potrivite în bancă</span>
      </p>
      {preview.warnings.length > 0 && (
        <ul className="space-y-1 rounded-lg border border-warning/40 bg-warning-soft px-3 py-2 text-sm" data-testid="differentiation-warnings">
          {preview.warnings.map((w) => <li key={w}>{w}</li>)}
        </ul>
      )}
      <div className="grid gap-3 sm:grid-cols-3">
        {preview.levels.map((l) => (
          <section key={l.level} className="rounded-lg border p-2" aria-label={LEVEL_NAMES[l.level]}>
            <h3 className="text-sm font-semibold">{LEVEL_NAMES[l.level]}</h3>
            <p className="mb-2 text-xs text-muted-foreground">
              {l.wantEasy} ușoare · {l.wantMedium} medii · {l.wantHard} grele
            </p>
            {l.students === 0 && <p className="text-xs text-muted-foreground">Niciun elev.</p>}
            <ul className="space-y-1.5">
              {preview.students.filter((s) => s.level === l.level).map((s) => (
                <li key={s.studentId} className="space-y-0.5 text-sm">
                  {/* Only the name is cut with "…" in the narrow column: "(mutat)" always stays on screen. */}
                  <p className="flex min-w-0 items-baseline gap-1 font-medium">
                    <span className="truncate" title={s.name}>{s.name}</span>
                    {s.overridden && <span className="shrink-0 text-xs font-normal text-muted-foreground">{' '}(mutat)</span>}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {s.questions < 5 ? `${s.questions} întrebări răspunse` : `${s.percent ?? 0}% din ${s.questions} întrebări`}
                  </p>
                  <select
                    aria-label={`Mută pe ${s.name} la nivelul…`}
                    className={selectClass + ' h-7 text-xs'}
                    value={String(s.level)}
                    disabled={disabled}
                    onChange={(e) => onMove(s.studentId, Number(e.target.value))}
                  >
                    {[1, 2, 3].map((n) => <option key={n} value={n}>{n === s.level ? `Nivel ${n}` : `Mută la nivelul ${n}`}</option>)}
                  </select>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  )
}
