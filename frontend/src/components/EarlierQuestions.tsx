import { useState } from 'react'
import { MathContent } from '@/components/MathContent'
import { ZoomableImage } from '@/components/QuestionImage'
import { Button } from '@/components/ui/button'
import type { useEarlierPicks } from '@/components/useEarlierPicks'
import { questionImageUrl, type EarlierQuestion } from '@/lib/api'
import { knewText } from '@/lib/earlierQuestions'
import { formatDay, roCount } from '@/lib/format'

type Picks = ReturnType<typeof useEarlierPicks>

/** „Adaugă la final 3 întrebări din capitole mai vechi” in the homework dialogs; nothing when there is nothing to add. */
export function EarlierQuestions({ picks }: { picks: Picks }) {
  const [open, setOpen] = useState(false)
  if (picks.failed) {
    return (
      <p className="text-xs text-muted-foreground">
        Nu am putut căuta întrebări din capitole mai vechi. Tema se poate da și fără ele.
      </p>
    )
  }
  if (picks.shown.length === 0) return null
  const chapters = [...new Set(picks.shown.map((q) => q.chapter))].join(', ')
  return (
    <div className="space-y-2 rounded-lg border p-3" data-testid="earlier-questions">
      <label className="flex items-center gap-2 text-sm font-medium">
        <input type="checkbox" checked={picks.on} onChange={(e) => picks.tick(e.target.checked)} />
        Adaugă la final {roCount(picks.shown.length, 'întrebare', 'întrebări')} din capitole mai vechi
      </label>
      <p className="text-xs text-muted-foreground">{chapters}</p>
      {picks.timed && (
        <p className="text-xs text-muted-foreground">Testul are limită de timp: bifează doar dacă le ajunge timpul.</p>
      )}
      {picks.on && (
        <Button type="button" size="xs" variant="outline" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? 'Ascunde întrebările' : 'Vezi întrebările'}
        </Button>
      )}
      {picks.on && open && (
        <ol className="space-y-3">
          {picks.shown.map((q) => <EarlierRow key={q.itemId} question={q} picks={picks} />)}
        </ol>
      )}
    </div>
  )
}

function EarlierRow({ question, picks }: { question: EarlierQuestion; picks: Picks }) {
  const other = picks.other(question.itemId)
  return (
    <li className="space-y-1 border-t pt-2">
      <p className="text-xs text-muted-foreground">
        {question.chapter} · {formatDay(question.metAt)} · {knewText(question)}
      </p>
      <MathContent className="line-clamp-2 text-sm">{question.statement}</MathContent>
      {question.image && (
        <ZoomableImage src={questionImageUrl(question.itemId, question.image)} alt="Figura întrebării" imgClassName="max-h-24" />
      )}
      <div className="flex flex-wrap gap-2">
        {other !== null && (
          <Button type="button" size="xs" variant="outline" onClick={() => picks.swap(question.itemId, other)}>
            Altă întrebare
          </Button>
        )}
        <Button type="button" size="xs" variant="ghost" onClick={() => picks.remove(question.itemId)}>Scoate</Button>
      </div>
    </li>
  )
}
