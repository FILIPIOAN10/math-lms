import { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { FormulaStarProvider } from '@/components/formulas/FormulaCard'
import { MarkdownText } from '@/components/MarkdownText'
import { HomeSection } from '@/components/home/HomeBits'
import {
  ApiError,
  approveWrittenLesson,
  editWrittenLesson,
  getWrittenLesson,
  type WrittenLesson,
  type WrittenLessonClaim,
  type WrittenLessonSource,
} from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { useGlossary, useWrittenLesson } from '@/lib/queries'
import { useAppQueryClient } from '@/lib/queryClient'
import { queryKeys } from '@/lib/queryKeys'
import { FORMULAS_SECTION, splitFormulas } from '@/lib/formulaBlocks'
import { cn } from '@/lib/utils'

const COLOUR_CLASS: Record<WrittenLessonClaim['colour'], string> = {
  green: 'border-l-success bg-success/5',
  yellow: 'border-l-warning bg-warning/10',
  red: 'border-l-destructive bg-destructive/10',
}

/** The bits of HTML a transcription left in a source (<u>, <b>, <br>…): the reader would show them as text. */
function withoutTags(text: string) {
  return text.replace(/<\/?(?:u|b|i|em|strong|span|sup|sub|br)\b[^>]*>/gi, '')
}

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`
}

/** One claim of the review: its colour, why, and the sources it stands on (opened on demand). */
function ClaimRow({ claim, sources, photoUrl }: {
  claim: WrittenLessonClaim
  sources: Map<string, WrittenLessonSource>
  photoUrl?: (photoId: number) => string
}) {
  const [open, setOpen] = useState<string | null>(null)
  return (
    <div data-testid={`claim-${claim.id}`} data-colour={claim.colour}
      className={cn('space-y-1 rounded-md border-l-4 px-3 py-2', COLOUR_CLASS[claim.colour])}>
      <span className="font-mono text-xs text-muted-foreground">{claim.id}</span>
      {claim.text && <MarkdownText photoUrl={photoUrl} headingLevel={5}>{claim.text}</MarkdownText>}
      {claim.reasons.map((reason) => <p key={reason} className="text-sm text-muted-foreground">{reason}</p>)}
      <div className="flex flex-wrap gap-1">
        {claim.sourceIds.filter((id) => sources.has(id)).map((id) => (
          <Button key={id} size="sm" variant="ghost" className="h-7 text-xs" aria-expanded={open === id}
            onClick={() => setOpen((o) => (o === id ? null : id))}>
            {`${id} · ${sources.get(id)!.label}`}
          </Button>
        ))}
      </div>
      {open && sources.get(open) && (
        <div className="rounded bg-muted px-3 py-2 text-sm">
          <MarkdownText photoUrl={photoUrl} headingLevel={6}>{withoutTags(sources.get(open)!.text)}</MarkdownText>
        </div>
      )}
    </div>
  )
}

/**
 * A chapter's NEW lesson (V78): written from every source of the chapter and checked claim by claim. A student reads
 * it once the teacher has approved it and shown the chapter; the teacher reviews the claims with the colours of the
 * checks, may correct the text, and approves it (never with a red claim in the AI's text).
 */
export function WrittenLessonSection({ chapterId, teacher, photoUrl }: {
  chapterId: number
  teacher: boolean
  photoUrl?: (photoId: number) => string
}) {
  const client = useAppQueryClient()
  // keyed by chapter; the chapter page works without it
  const lesson = useWrittenLesson(chapterId).data ?? null
  const setLesson = (l: WrittenLesson) => client.setQueryData<WrittenLesson>(queryKeys.chapters.writtenLesson(chapterId), l)
  const glossary = useGlossary(!teacher).data
  const [error, setError] = useState<string | null>(null)
  const [reviewing, setReviewing] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)
  const [readYellow, setReadYellow] = useState(false)
  const [busy, setBusy] = useState(false)
  const editor = useRef<HTMLTextAreaElement>(null)
  // Where „Adaugă o formulă” puts the block: the caret the teacher chose, else the end of the formulas section.
  const place = useRef<number | null>(null)

  if (!lesson?.exists || !lesson.markdown) return null
  if (!teacher) {
    return (
      <HomeSection title="Lecția">
        <FormulaStarProvider chapterId={chapterId}>
          <MarkdownText photoUrl={photoUrl} headingLevel={3} speakable glossary={glossary}>{lesson.markdown}</MarkdownText>
        </FormulaStarProvider>
      </HomeSection>
    )
  }

  const red = lesson.redCount ?? 0
  const yellow = lesson.yellowCount ?? 0
  const edited = Boolean(lesson.editedByTeacher)
  const approved = lesson.status === 'approved'
  const canApprove = !approved && (edited || (red === 0 && (yellow === 0 || readYellow)))
  const sources = new Map((lesson.sources ?? []).map((s) => [s.id, s]))

  function run(action: () => Promise<void>) {
    setBusy(true)
    setError(null)
    action()
      .then(() => getWrittenLesson(chapterId))
      .then((l) => {
        setLesson(l)
        setEditing(null)
        // an approval also ends the AI's run that waited for it
        void client.invalidateQueries({ queryKey: queryKeys.chapters.lessonRun(chapterId) })
      })
      .catch((e) => {
        setError(errorMessage(e))
        // 409: the lesson changed since it was opened - show the version that is there now, to be read first
        if (e instanceof ApiError && e.status === 409) getWrittenLesson(chapterId).then(setLesson).catch(() => undefined)
      })
      .finally(() => setBusy(false))
  }

  let state: string
  if (approved) state = 'Aprobată. Elevii o văd după ce arăți capitolul („Arată-o elevilor”).'
  else if (edited) state = 'Textul e corectat de tine: culorile de mai jos erau pentru textul scris de AI. Elevii n-o văd.'
  else state = `Ciornă: ${plural(red, 'roșie', 'roșii')}, ${yellow} de citit. Elevii n-o văd.`

  let groups: { where: string; claims: WrittenLessonClaim[] }[] = []
  for (const claim of lesson.claims ?? []) {
    const last = groups[groups.length - 1]
    if (last && last.where === claim.where) last.claims.push(claim)
    else groups = [...groups, { where: claim.where, claims: [claim] }]
  }

  return (
    <HomeSection title="Lecția">
      <p className={cn('text-sm', !approved && red > 0 && !edited ? 'font-medium text-destructive'
        : 'text-muted-foreground')}>{state}</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" aria-expanded={reviewing} onClick={() => setReviewing((r) => !r)}>
          {reviewing ? 'Arată lecția' : 'Revizuiește afirmațiile'}
        </Button>
        <Button size="sm" variant="outline" onClick={() => {
          place.current = null
          setEditing(editing === null ? lesson.markdown ?? '' : null)
        }}>
          {editing === null ? 'Corectează textul' : 'Renunță la corectură'}
        </Button>
        {!approved && !edited && yellow > 0 && (
          <label className="flex items-center gap-1 text-sm">
            <input type="checkbox" checked={readYellow} onChange={(e) => setReadYellow(e.target.checked)} />
            Am citit afirmațiile galbene
          </label>
        )}
        {!approved && (
          <Button size="sm" disabled={busy || !canApprove}
            title={red > 0 && !edited ? 'O afirmație roșie trebuie corectată întâi.' : undefined}
            onClick={() => run(() => approveWrittenLesson(chapterId, readYellow, lesson.updatedAt))}>
            Aprobă lecția
          </Button>
        )}
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {editing !== null && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => {
              const next = withFormulaBlock(editing, place.current)
              place.current = next.end
              setEditing(next.text)
              requestAnimationFrame(() => {
                editor.current?.focus()
                editor.current?.setSelectionRange(next.cursor, next.cursor)
              })
            }}>
              Adaugă o formulă
            </Button>
            <p className="text-xs text-muted-foreground">{formulaCount(editing)} Se adaugă singure și rândurile cu
              $…$ din secțiunea „Formule și proprietăți”.</p>
          </div>
          <Textarea ref={editor} aria-label="Textul lecției" className="min-h-96 font-mono text-xs" value={editing}
            onChange={(e) => setEditing(e.target.value)}
            onSelect={(e) => {
              place.current = e.currentTarget.selectionStart
            }} />
          <Button size="sm" disabled={busy || !editing.trim()} onClick={() => run(() => editWrittenLesson(chapterId, editing))}>
            Salvează
          </Button>
        </div>
      )}
      {editing === null && reviewing && (
        <div className="space-y-4">
          {groups.map((group, i) => (
            <div key={`${group.where}-${i}`} className="space-y-2">
              <h3 className="text-sm font-semibold">{group.where}</h3>
              {group.claims.map((claim) => (
                <ClaimRow key={claim.id} claim={claim} sources={sources} photoUrl={photoUrl} />
              ))}
            </div>
          ))}
        </div>
      )}
      {editing === null && !reviewing && (
        <MarkdownText photoUrl={photoUrl} headingLevel={3}>{lesson.markdown}</MarkdownText>
      )}
    </HomeSection>
  )
}

function formulaCount(markdown: string): string {
  const n = splitFormulas(markdown).filter((s) => s.kind === 'formula').length
  return n === 1 ? 'Elevii pot salva 1 formulă din lecție.' : `Elevii pot salva ${n} formule din lecție.`
}

/**
 * A `:::formula` block with an id not used yet, on its own lines: after the line of `caret` (and after the block the
 * caret is in), or, with no caret chosen, at the end of the formulas section (else of the lesson). The cursor goes
 * between the `$`; `end` is right after the block, so a second press adds the next one below it.
 */
function withFormulaBlock(text: string, caret: number | null): { text: string; cursor: number; end: number } {
  const used = new Set(splitFormulas(text).flatMap((s) => (s.kind === 'formula' ? [s.slug] : [])))
  let id = 'formula-noua'
  for (let n = 2; used.has(id); n++) id = `formula-noua-${n}`
  const at = caret === null ? sectionEnd(text) : lineEnd(text, Math.min(caret, text.length))
  const head = text.slice(0, at)
  const lead = head === '' || head.endsWith('\n') ? '' : '\n'
  const opening = `${lead}:::formula id=${id} name="Formulă nouă"\n$`
  const block = `${opening} $\n:::\n`
  return { text: head + block + text.slice(at), cursor: at + opening.length, end: at + block.length }
}

/** Just after the line holding `at`; past a closing `:::` right below, so a block is never split. */
function lineEnd(text: string, at: number): number {
  if (at > 0 && text[at - 1] === '\n') return at
  const nl = text.indexOf('\n', at)
  const end = nl < 0 ? text.length : nl + 1
  return text.slice(end).startsWith(':::\n') || text.slice(end) === ':::' ? Math.min(text.length, end + 4) : end
}

function sectionEnd(text: string): number {
  const lines = text.split('\n')
  const start = lines.findIndex((l) => l.trim() === FORMULAS_SECTION)
  if (start < 0) return text.length
  const next = lines.findIndex((l, i) => i > start && l.trim().startsWith('#'))
  return next < 0 ? text.length : lines.slice(0, next).join('\n').length + 1
}
