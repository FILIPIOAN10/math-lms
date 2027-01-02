import { useState } from 'react'
import type { QuizFolders, QuizListSummary, QuizSummary } from '@/lib/api'
import { foldersIn, foldersUnder, folderPath, pathLabel } from '@/lib/quizFolders'
import { matchesQuery, wordsOnly } from '@/lib/search'
import { useSelection } from '@/lib/useSelection'

/** What was done with a test, as the second filter asks it; the numbers come from the list's summaries. */
const USES: Record<string, (row: QuizListSummary | undefined) => boolean> = {
  HOMEWORK: (row) => !!row?.dueAt,
  NO_HOMEWORK: (row) => !row?.dueAt,
  PAPERS: (row) => (row?.papers ?? 0) > 0,
  NO_PAPERS: (row) => (row?.papers ?? 0) === 0,
  TO_CHECK: (row) => (row?.toCheck ?? 0) > 0,
}

export type QuizOrder = 'NAME' | 'NEWEST' | 'DUE' | 'AVERAGE'

/** A test's place in the order asked for, smallest first; one without the number asked about (no deadline, no grade) is last. */
function placeOf(q: QuizSummary, order: QuizOrder, summaries: Record<number, QuizListSummary>, now: number): number {
  const row = summaries[q.id]
  if (order === 'NEWEST') return -q.id
  if (order === 'AVERAGE') return row?.average ?? Infinity
  if (order !== 'DUE') return 0
  if (!row?.dueAt) return Infinity
  const due = Date.parse(row.dueAt)
  // the next deadline first; those already passed after every one to come, the latest first
  return due >= now ? due : 1e15 - due
}

/** By place, and by name where that is the same. */
function sorted<T extends { id: number }>(items: T[], place: (item: T) => number, name: (item: T) => string): T[] {
  const places = new Map(items.map((item) => [item.id, place(item)]))
  return [...items].sort((a, b) => {
    const [x, y] = [places.get(a.id)!, places.get(b.id)!]
    return x === y ? name(a).localeCompare(name(b), 'ro', { numeric: true }) || a.id - b.id : x - y
  })
}

/**
 * What the list of tests shows of `quizzes` in the open folder (`openId`, null = the page itself): the filters, the
 * order, the rows they leave and the ticked ones. The filters and the order go for the folders too: one stays while it
 * holds a test that fits, and stands where the first of its tests would (the newest folder first, for the newest). A
 * search looks in all the folders and shows what it found in one list.
 */
export function useQuizListView(quizzes: QuizSummary[], summaries: Record<number, QuizListSummary>,
  { folders, tests }: QuizFolders, openId: number | null) {
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('')
  const [className, setClassName] = useState('')
  const [use, setUse] = useState('')
  // By name, numbers as numbers (Testul 2 before Testul 10): the server sends them in no order of its own.
  const [order, setOrder] = useState<QuizOrder>('NAME')
  // The tests of the classes in the archive wait behind a click: with them the list would only grow, year after year.
  const [showArchived, setShowArchived] = useState(false)
  const [openedAt] = useState(() => Date.now())
  const selection = useSelection()

  const folderOf = new Map(tests.map((t) => [t.quizId, t.folderId]))
  /** The tests of a folder and of all the folders in it. */
  const under = (list: QuizSummary[], folderId: number | null) => {
    if (folderId === null) return list
    const ids = new Set([folderId, ...foldersUnder(folders, folderId).map((f) => f.id)])
    return list.filter((q) => ids.has(folderOf.get(q.id) ?? 0))
  }
  const searching = query.trim() !== ''
  const narrowed = status !== '' || className !== '' || use !== ''
  const all = under(quizzes, openId)
  const listed = showArchived ? all : all.filter((q) => !q.classArchived)
  /** What the filters leave, in the open folder and in the folders in it. */
  const kept = listed.filter((q) => (status === '' || q.status === status)
    && (className === '' || q.schoolClassName === className)
    && (use === '' || USES[use](summaries[q.id])))
  const found = kept.filter((q) => matchesQuery(query, q.title, q.schoolClassName, wordsOnly(q.description)))
  const place = (q: QuizSummary) => placeOf(q, order, summaries, openedAt)
  const visible = sorted(searching ? found : found.filter((q) => (folderOf.get(q.id) ?? null) === openId), place, (q) => q.title)
  const shownFolders = (searching ? foldersUnder(folders, openId).filter((f) => matchesQuery(query, f.name)) : foldersIn(folders, openId))
    .map((folder) => ({ ...folder, holds: under(kept, folder.id) }))
    .filter((f) => !narrowed || f.holds.length > 0)
  const placeOfFolder = (f: (typeof shownFolders)[number]) =>
    (order === 'NAME' ? 0 : order === 'NEWEST' ? -f.id : Math.min(...f.holds.map(place)))
  // „Evaluare Națională" on a hundred tests tells none of them apart: a row says only what is its own.
  const descriptions = new Map<string, number>()
  for (const q of listed) if (q.description) descriptions.set(q.description, (descriptions.get(q.description) ?? 0) + 1)
  /** "Art / 2026", when it is not the open folder itself. */
  const whereIs = (folderId: number | null | undefined) =>
    (folderId === openId ? null : pathLabel(folderPath(folders, folderId)) || null)
  return {
    openId,
    /** The folders to show, each with what it holds; `fitting`: how many of its tests the filters leave, when one is on. */
    folders: sorted(shownFolders, placeOfFolder, (f) => f.name)
      .map(({ holds, ...folder }) => ({
        folder,
        tests: under(listed, folder.id).length,
        fitting: narrowed ? holds.length : null,
        folders: foldersIn(folders, folder.id).length,
        where: whereIs(folder.parentId),
      })),
    /** How many tests the search and the filters leave, in the folders too. */
    found: found.length,
    /** The folder a test was found in, when it is not the open one. */
    whereIs: (q: QuizSummary) => whereIs(folderOf.get(q.id)),
    /** A test's description, unless others have the same one; a search shows it anyway: it may be what was found. */
    descriptionOf: (q: QuizSummary) => (searching || descriptions.get(q.description ?? '') === 1 ? q.description : null),
    filters: {
      query, setQuery, status, setStatus, className, setClassName, use, setUse, showArchived, setShowArchived,
      /** How many dropdowns narrow the list. */
      chosen: [status, className, use].filter((value) => value !== '').length,
      active: searching || narrowed,
      clear: () => {
        setQuery('')
        setStatus('')
        setClassName('')
        setUse('')
      },
    },
    /** Not a filter: it hides nothing, so „Șterge filtrele” leaves it. */
    order,
    setOrder,
    /** Before the filters: in the open folder, and in the folders in it. */
    listed,
    visible,
    archivedCount: all.filter((q) => q.classArchived).length,
    classNames: [...new Set(listed.map((q) => q.schoolClassName).filter((n): n is string => n !== null))]
      .sort((a, b) => a.localeCompare(b, 'ro', { numeric: true })),
    selection,
    /** Only the ticked tests the filters still show: a hidden one is never deleted or published unseen. */
    selected: visible.filter((q) => selection.has(q.id)),
  }
}

export type QuizListView = ReturnType<typeof useQuizListView>
