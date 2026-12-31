import { type AdminUserSummary, type EnChapterSummary, type GlossaryTerm, type QuizSummary, type Role } from '@/lib/api'
import { isStaff, navItems, secondaryNavItems, STUDENT_INNER_PAGES } from '@/lib/roles'
import { matchesQuery } from '@/lib/search'

/**
 * The search behind Ctrl+K: every page of the role, and - typed for - the teacher's tests and students, or the EN
 * chapters. Pure functions; the palette (CommandPalette) loads the lists and draws the result.
 */
export type CommandGroup = 'Pagini' | 'Teste' | 'Elevi' | 'Capitole' | 'Dicționar'

export interface CommandEntry {
  /** Unique in the palette: "page:/admin/grading", "quiz:12". */
  id: string
  group: CommandGroup
  label: string
  /** The grey words after the label: a class, an email. Searched too. */
  hint?: string
  /** Other words that find it ("note" finds Corectură). Searched, never shown. */
  keywords?: string
  /** Where it leads; empty for an entry that opens something over the page instead. */
  to: string
  opens?: 'feedback'
}

const GROUP_ORDER: CommandGroup[] = ['Pagini', 'Teste', 'Elevi', 'Capitole', 'Dicționar']

/** Words a user may type for a page whose name says it differently. */
const PAGE_KEYWORDS: Record<string, string> = {
  '/': 'acasa start inceput',
  '/admin/grading': 'note corectare lucrari punctaje',
  '/admin/students': 'conturi aprobare invitatii parinti',
  '/admin/content': 'clase materie carti lectii',
  '/admin/quizzes': 'quiz simulare',
  '/admin/assignments': 'teme termene predare',
  '/review': 'repetare grile zilnic',
  '/caiet-greseli': 'greseli gresite caiet reincearca invatat',
  '/simulare': 'simulare examen evaluare nationala en subiect nota cronometru',
  '/fisa-formule': 'fisa formule formula teorema repeta tipareste',
  '/dictionar': 'glosar termeni definitii cuvinte notiuni',
  '/calcul-rapid': 'calcul mintal minut inmultiri tabla joc record',
  '/exersez': 'exersare practica exercitii',
  '/content': 'carti lectii materie',
  '/capitole': 'lectii teorie modele rezolvate',
  '/progress': 'note grafic evolutie',
  '/plan': 'tinta nota evaluare nationala saptamani program',
  '/anul-meu': 'an scolar cifre diploma statistici',
  '/quizzes': 'note rezultate',
  '/account': 'parola tema intunecata email date export',
  '/admin/journal': 'audit istoric cine a schimbat',
  '/admin/feedback': 'mesaje probleme erori sesizari feedback',
  '/admin/usage': 'statistici pagini deschise numaratori utilizare',
  '/admin/quizzes/ai-import': 'ai fotografii poze scanare',
  '/admin/question-bank': 'banca intrebari cautare reutilizare dificultate grila',
  '/admin/culegere': 'culegere teme recapitulative exercitii aprobare',
  '/mesaje': 'mesaje conversatii profesor elev parinte intreaba',
  '/calendar': 'calendar teme teste evaluare nationala program',
}

/** The role's pages: the main links, the rarer ones, homework for the staff, and the account. */
export function pageEntries(role: Role): CommandEntry[] {
  const pages = [
    ...navItems(role),
    ...secondaryNavItems(role),
    // Reached from a page's tabs or buttons rather than the side menu, but still a search away.
    ...(isStaff(role) ? [{ to: '/admin/quizzes/ai-import', label: 'Import din poze' }, { to: '/admin/assignments', label: 'Teme' },
      { to: '/admin/culegere', label: 'Culegere' }, { to: '/dictionar', label: 'Dicționar' }] : []),
    ...(role === 'ADMIN' ? [{ to: '/admin/usage', label: 'Folosire' }, { to: '/admin/feedback', label: 'Ce nu merge' }] : []),
    ...(role === 'STUDENT' ? STUDENT_INNER_PAGES : []),
    { to: '/account', label: 'Contul meu' },
  ]
  const seen = new Set<string>()
  return pages.flatMap(({ to, label }) => {
    if (seen.has(to)) return []
    seen.add(to)
    return [{ id: `page:${to}`, group: 'Pagini' as const, label, keywords: PAGE_KEYWORDS[to], to }]
  })
}

/** „Spune-ne ce nu merge”, for everyone: the last of the pages, opened over the one they are on. */
export const FEEDBACK_ENTRY: CommandEntry = {
  id: 'open:feedback', group: 'Pagini', label: 'Spune-ne ce nu merge', keywords: 'ajutor problema eroare feedback sesizare',
  to: '', opens: 'feedback',
}

export function quizEntries(quizzes: QuizSummary[]): CommandEntry[] {
  return quizzes.map((q) => ({
    id: `quiz:${q.id}`,
    group: 'Teste',
    label: q.title,
    hint: q.schoolClassName ?? 'Toate clasele',
    to: `/admin/quizzes/${q.id}`,
  }))
}

export function studentEntries(students: AdminUserSummary[]): CommandEntry[] {
  return students.map((s) => ({
    id: `student:${s.id}`,
    group: 'Elevi',
    label: s.fullName,
    hint: s.email,
    to: `/admin/students/${s.id}`,
  }))
}

/** The chapters (not their sections), on the page this role reads them: an admin edits, everyone else learns. */
export function chapterEntries(chapters: EnChapterSummary[], role: Role): CommandEntry[] {
  const base = role === 'ADMIN' ? '/admin/en-chapters' : '/capitole'
  return chapters
    .filter((c) => c.parentId === null)
    .map((c) => ({ id: `chapter:${c.id}`, group: 'Capitole', label: c.title, hint: c.code, to: `${base}/${c.id}` }))
}

/** The dictionary's terms: each opens the dictionary at that word. */
export function glossaryEntries(terms: GlossaryTerm[]): CommandEntry[] {
  return terms.map((t) => ({ id: `term:${t.id}`, group: 'Dicționar', label: t.term, to: `/dictionar?termen=${t.id}` }))
}

export interface CommandSection {
  group: CommandGroup
  entries: CommandEntry[]
}

/**
 * What the palette lists for `query`: with nothing typed, the pages (where to go); typed, everything that matches,
 * grouped, at most `perGroup` of each so one long list does not push the others away.
 */
export function searchCommands(entries: CommandEntry[], query: string, perGroup = 6): CommandSection[] {
  const typed = query.trim() !== ''
  const found = entries.filter((e) =>
    typed ? matchesQuery(query, e.label, e.hint, e.keywords) : e.group === 'Pagini')
  return GROUP_ORDER.flatMap((group) => {
    const inGroup = found.filter((e) => e.group === group)
    return inGroup.length === 0 ? [] : [{ group, entries: typed ? inGroup.slice(0, perGroup) : inGroup }]
  })
}
