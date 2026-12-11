import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { OptionStat } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { selectClass } from '@/lib/formClasses'
import { suggestedName } from '@/lib/misconceptions'
import type { MisconceptionTagging } from '@/lib/useMisconceptionTagging'
import { cn } from '@/lib/utils'

const NEW = 'new'

/**
 * Under a wrong option's explanation: which typical mistake of the catalogue it gives away (V118), so the same mistake
 * is followed across tests. "+ Greșeală nouă" asks for a short name (the explanation itself when it is short) and
 * tags the option with the new entry.
 */
export function MisconceptionTagSelect({ option, tagging }: { option: OptionStat; tagging: MisconceptionTagging }) {
  const current = tagging.tags[option.id] ?? null
  const [naming, setNaming] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await action()
      setNaming(null)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  function change(value: string) {
    if (value === NEW) {
      setError(null)
      setNaming(suggestedName(option.mistake))
      return
    }
    void run(() => tagging.tag(option.id, value === '' ? null : Number(value)))
  }

  return (
    <div className="w-full space-y-1 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={`mtag-${option.id}`} className="text-muted-foreground">Greșeala tipică</label>
        <select
          id={`mtag-${option.id}`}
          data-testid="misconception-tag"
          className={cn(selectClass, 'h-8 max-w-full text-xs sm:max-w-72')}
          value={naming !== null ? NEW : current === null ? '' : String(current)}
          disabled={busy}
          onChange={(e) => change(e.target.value)}
        >
          <option value="">— neetichetată —</option>
          {tagging.catalogue.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          <option value={NEW}>+ Greșeală nouă în catalog…</option>
        </select>
        {busy && <span className="text-muted-foreground">Se salvează...</span>}
      </div>
      {naming !== null && (
        <form className="flex flex-wrap items-center gap-2"
              onSubmit={(e) => { e.preventDefault(); void run(() => tagging.addAndTag(option.id, naming.trim())) }}>
          <Input aria-label={`Numele greșelii noi pentru varianta ${option.letter})`} value={naming} maxLength={120}
                 onChange={(e) => setNaming(e.target.value)} placeholder="Un nume scurt: „Adună numitorii”"
                 className="h-8 max-w-full text-xs sm:max-w-72" />
          <Button type="submit" size="xs" disabled={busy || naming.trim() === ''}>Adaugă și etichetează</Button>
          <Button type="button" size="xs" variant="ghost" onClick={() => setNaming(null)}>Renunță</Button>
        </form>
      )}
      {error && <p role="alert" className="text-destructive">{error}</p>}
    </div>
  )
}
