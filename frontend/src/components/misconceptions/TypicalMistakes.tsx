import { Link } from 'react-router-dom'
import { HomeSection } from '@/components/home/HomeBits'
import { LoadFailed } from '@/components/LoadFailed'
import { MathContent } from '@/components/MathContent'
import {
  getChildMisconceptions,
  getMyMisconceptions,
  getStudentMisconceptions,
  type StudentMisconception,
} from '@/lib/api'
import { misconceptionNote, misconceptionTally } from '@/lib/misconceptions'
import { useCached } from '@/lib/useCached'
import { cn } from '@/lib/utils'

/** How many a student and a parent see at once: the ones still to clear up come first. */
const SHOWN = 5

/**
 * One student's typical mistakes (V118), one card each: the teacher's name for it, what to know instead, how often and
 * when, whether it was said with „Știu sigur”, and the EN lesson. `you`: the student's own wording.
 */
export function TypicalMistakesList({ items, you, limit }: { items: StudentMisconception[]; you: boolean; limit?: number }) {
  const shown = limit ? items.slice(0, limit) : items
  return (
    <ul className="space-y-2" data-testid="typical-mistakes">
      {shown.map((m) => {
        const note = misconceptionNote(m, you)
        return (
          <li key={m.id} className={cn('space-y-1 rounded-lg border bg-card p-3 text-sm', m.rightSince && 'border-success/40')}>
            <p className="font-medium"><MathContent inline>{m.name}</MathContent></p>
            {m.explanation && (
              <p className="text-muted-foreground"><MathContent inline>{m.explanation}</MathContent></p>
            )}
            <p className="text-xs text-muted-foreground">{misconceptionTally(m)}</p>
            {note && (
              <p className={cn('text-xs font-medium', m.rightSince ? 'text-success' : 'text-warning-foreground')}>{note}</p>
            )}
            {m.chapter && (
              <Link to={`/capitole/${m.chapter.id}`} className="inline-block text-xs underline">
                Lecția {m.chapter.code} · {m.chapter.title}
              </Link>
            )}
          </li>
        )
      })}
    </ul>
  )
}

/** One list, kept per key so coming back shows it at once (lib/useCached); `null` while loading. */
function useMistakes(key: string, load: () => Promise<StudentMisconception[]>) {
  const { data, error, reload } = useCached<StudentMisconception[]>(`misconceptions:${key}`, load)
  return { items: data, failed: error !== null && !data, retry: () => void reload() }
}

/** On the student's notebook page: nothing at all until a tagged mistake was made. */
export function MyTypicalMistakes() {
  const { items, failed, retry } = useMistakes('me', getMyMisconceptions)
  if (failed) return <LoadFailed message="Greșelile tipice nu s-au încărcat." onRetry={retry} />
  if (!items || items.length === 0) return null
  return (
    <HomeSection title="Greșelile tale tipice">
      <p className="text-sm text-muted-foreground">
        Aceeași greșeală, în mai multe întrebări. Citește ce trebuie să știi și apoi răspunde corect la o întrebare
        cu aceeași capcană.
      </p>
      <TypicalMistakesList items={items} you limit={SHOWN} />
    </HomeSection>
  )
}

/** On the parent's page of one child: the first few, never the answers. */
export function ChildTypicalMistakes({ childId }: { childId: number }) {
  const { items, failed, retry } = useMistakes(`child:${childId}`, () => getChildMisconceptions(childId))
  if (failed) return <LoadFailed message="Greșelile tipice nu s-au încărcat." onRetry={retry} />
  if (!items || items.length === 0) return null
  return (
    <HomeSection title="Greșeli tipice">
      <TypicalMistakesList items={items} you={false} limit={SHOWN} />
    </HomeSection>
  )
}

/** On the teacher's page of one student: folded, every mistake, from every paper. */
export function StudentTypicalMistakes({ studentId }: { studentId: number }) {
  const { items, failed, retry } = useMistakes(`student:${studentId}`, () => getStudentMisconceptions(studentId))
  if (failed) return <LoadFailed message="Greșelile tipice nu s-au încărcat." onRetry={retry} />
  if (!items) return null
  const open = items.filter((m) => !m.rightSince).length
  return (
    <details data-testid="student-typical-mistakes" className="space-y-3">
      <summary className="cursor-pointer font-medium">
        Greșeli tipice ({open} de lămurit · {items.length - open} lămurite)
      </summary>
      <div className="mt-3">
        {items.length === 0
          ? <p className="text-sm text-muted-foreground">Nicio greșeală tipică încă (doar variantele etichetate în catalog contează).</p>
          : <TypicalMistakesList items={items} you={false} />}
      </div>
    </details>
  )
}
