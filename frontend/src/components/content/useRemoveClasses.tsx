import type { ConfirmOptions } from '@/components/useConfirm'
import { attemptsInProgress, classContents, deleteClass, type SchoolClass } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { roCount } from '@/lib/format'

/**
 * Deletes one class (its ⋯ menu) or several (the ticks), each after one question. A class that still has books or tests
 * is asked about a second time, naming what would go; one with a test students are writing right now, a third time.
 */
export function useRemoveClasses({ confirm, onError, onDone }: {
  confirm: (options: ConfirmOptions) => Promise<boolean>
  onError: (message: string | null) => void
  /** Called once the questions are answered, also when some classes could not be deleted. */
  onDone: () => Promise<unknown>
}) {
  return async function removeClasses(chosen: SchoolClass[]) {
    if (chosen.length === 0) return
    const many = chosen.length > 1
    const names = <ul className="mb-2 list-disc pl-5">{chosen.map((c) => <li key={c.id}>{c.name}</li>)}</ul>
    const first = await confirm({
      title: many ? `Ștergi ${roCount(chosen.length, 'clasă', 'clase')}?` : `Ștergi clasa „${chosen[0].name}"?`,
      body: many ? names : undefined,
      confirmLabel: 'Șterge',
      destructive: true,
    })
    if (!first) return
    onError(null)
    const failures: string[] = []
    const withContents: { c: SchoolClass; books: number; quizzes: number }[] = []
    for (const c of chosen) {
      try {
        await deleteClass(c.id)
      } catch (e) {
        const contents = classContents(e)
        if (contents === null) failures.push(many ? `${c.name}: ${errorMessage(e)}` : errorMessage(e))
        else withContents.push({ c, ...contents })
      }
    }
    const beingWritten: SchoolClass[] = []
    if (withContents.length > 0) {
      const what = ({ books, quizzes }: { books: number; quizzes: number }) => [
        books > 0 ? `${roCount(books, 'carte', 'cărți')} (cu capitolele și exercițiile lor)` : null,
        quizzes > 0 ? `${roCount(quizzes, 'test', 'teste')} doar ale ei (cu notele elevilor)` : null,
      ].filter(Boolean).join(' și ')
      const single = withContents.length === 1
      const yes = await confirm({
        title: single ? `Ștergi clasa „${withContents[0].c.name}” cu tot conținutul?` : `Ștergi ${roCount(withContents.length, 'clasă', 'clase')} cu tot conținutul?`,
        body: (
          <>
            {single ? <>Clasa are {what(withContents[0])}. </> : (
              <ul className="mb-2 list-disc pl-5">{withContents.map((x) => <li key={x.c.id}>{x.c.name}: {what(x)}</li>)}</ul>
            )}
            Dacă continui, se șterg definitiv odată cu ea. Elevii rămân cu conturile lor, iar teoria (capitolele EN) nu se
            atinge. Nu se poate anula.
          </>
        ),
        confirmLabel: 'Șterge tot',
        destructive: true,
      })
      if (yes) {
        for (const { c } of withContents) {
          try {
            await deleteClass(c.id, true)
          } catch (e) {
            if (attemptsInProgress(e) !== null) beingWritten.push(c)
            else failures.push(many ? `${c.name}: ${errorMessage(e)}` : errorMessage(e))
          }
        }
      }
    }
    if (beingWritten.length > 0) {
      const yes = await confirm({
        title: beingWritten.length === 1
          ? 'Elevii lucrează chiar acum la un test al clasei. Ștergi oricum?'
          : `Elevii lucrează chiar acum la teste din ${roCount(beingWritten.length, 'clasă', 'clase')}. Le ștergi oricum?`,
        body: (
          <>
            <ul className="mb-2 list-disc pl-5">{beingWritten.map((c) => <li key={c.id}>{c.name}</li>)}</ul>
            Elevii care scriu acum nu mai pot preda: încercările lor neterminate se șterg odată cu testele.
          </>
        ),
        confirmLabel: 'Șterge oricum',
        destructive: true,
      })
      if (yes) {
        for (const c of beingWritten) {
          try {
            await deleteClass(c.id, true, true)
          } catch (e) {
            failures.push(many ? `${c.name}: ${errorMessage(e)}` : errorMessage(e))
          }
        }
      }
    }
    if (failures.length > 0) onError(failures.join(' · '))
    await onDone()
  }
}
