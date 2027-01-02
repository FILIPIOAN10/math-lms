import { BookA, BookOpen, Building2, Dumbbell, NotebookPen, Sigma, CalendarDays, ClipboardList, History, House, Library, MessageCircle, PenLine, RotateCcw, School, Tags, Timer, TrendingUp, Users, type LucideIcon } from 'lucide-react'
import { type Role } from '@/lib/api'

const LABELS: Record<Role, string> = { ADMIN: 'Administrator', TEACHER: 'Profesor', STUDENT: 'Elev', PARENT: 'Părinte', PRINCIPAL: 'Director' }

/** Staff: who works in the /admin pages. An ADMIN sees every class; a TEACHER only their own. */
export function isStaff(role: Role | null | undefined): boolean {
  return role === 'ADMIN' || role === 'TEACHER'
}

/** The role as people say it ("Profesor"), never the enum ("ADMIN"). */
export function roleLabel(role: Role | null): string {
  return role ? LABELS[role] : ''
}

/** Which count a link carries: the teacher's work queue, the student's new grades (S3), or what people say does not work. */
export type NavCount = 'grading' | 'pending' | 'newResults' | 'messages' | 'feedback'

/** Fired after something that changes a count (the student opened a new result), so the links re-read them now. */
export const NAV_COUNTS_CHANGED = 'mathlms:nav-counts-changed'

export interface NavItem {
  to: string
  label: string
  /** The word under the icon in the phone's tab bar, where "Testele mele" does not fit. */
  short?: string
  icon: LucideIcon
  count?: NavCount
  testId?: string
  /** Other addresses that belong to this link (it is shown as the current page there too). */
  also?: string[]
}

const NAV: Record<Role, NavItem[]> = {
  STUDENT: [
    // Five links, the same on a computer and in the phone's tab bar; every other page is inside one of them.
    { to: '/', label: 'Acasă', icon: House, also: ['/calendar'] },
    { to: '/quizzes', label: 'Testele mele', short: 'Teste', icon: ClipboardList, count: 'newResults', also: ['/simulare'] },
    { to: '/exersez', label: 'Exersez', icon: Dumbbell, testId: 'my-practice',
      also: ['/review', '/caiet-greseli', '/capitole', '/fisa-formule', '/dictionar', '/calcul-rapid', '/content'] },
    { to: '/progress', label: 'Progresul meu', short: 'Progres', icon: TrendingUp, testId: 'my-progress', also: ['/plan', '/saptamana', '/anul-meu'] },
    { to: '/mesaje', label: 'Mesaje', short: 'Mesaje', icon: MessageCircle, count: 'messages' },
  ],
  // Parents have their own start page plus private messages and a calendar for their children.
  PARENT: [
    { to: '/', label: 'Acasă', icon: House },
    { to: '/mesaje', label: 'Mesaje', short: 'Mesaje', icon: MessageCircle, count: 'messages' },
    { to: '/calendar', label: 'Calendar', icon: CalendarDays },
  ],
  // 7.5: the principal reads the school's classes in numbers, nothing else.
  PRINCIPAL: [
    { to: '/', label: 'Panou', icon: House },
  ],
  // Five links (T6): quizzes and homework are one "Teste" area with tabs; approving, inviting and linking people is
  // one "Elevi" page.
  ADMIN: [
    { to: '/', label: 'Acasă', icon: House },
    // The EN chapter pages are content too: the teacher reaches them from the Clase page and from Acasă.
    { to: '/admin/content', label: 'Clase', icon: School, also: ['/admin/classes', '/admin/en-chapters'] },
    { to: '/admin/quizzes', label: 'Teste', icon: ClipboardList, also: ['/admin/assignments'], testId: 'admin-tests' },
    { to: '/admin/grading', label: 'Corectură', icon: PenLine, count: 'grading' },
    { to: '/admin/students', label: 'Elevi', icon: Users, count: 'pending', also: ['/admin/pending', '/admin/links'] },
    { to: '/mesaje', label: 'Mesaje', icon: MessageCircle, count: 'messages' },
    { to: '/calendar', label: 'Calendar', icon: CalendarDays },
  ],
  // The same pages limited to the teacher's own classes; approving accounts stays with the admins (no count).
  TEACHER: [
    { to: '/', label: 'Acasă', icon: House },
    { to: '/admin/content', label: 'Clase', icon: School, also: ['/admin/classes'] },
    { to: '/admin/quizzes', label: 'Teste', icon: ClipboardList, also: ['/admin/assignments'], testId: 'admin-tests' },
    { to: '/admin/grading', label: 'Corectură', icon: PenLine, count: 'grading' },
    { to: '/admin/students', label: 'Elevi', icon: Users },
    { to: '/mesaje', label: 'Mesaje', icon: MessageCircle, count: 'messages' },
    { to: '/calendar', label: 'Calendar', icon: CalendarDays },
  ],
}

/**
 * The pages a role opens rarely, under "Mai mult" in the side menu and on the phone (and in the search, Ctrl+K): kept out
 * of the main links so those stay five. A student's and a parent's pages all fit the main links.
 */
const MORE: Record<Role, NavItem[]> = {
  STUDENT: [],
  PARENT: [],
  PRINCIPAL: [],
  ADMIN: [
    { to: '/admin/en-chapters', label: 'Capitole EN', icon: BookOpen, also: ['/dictionar'] },
    { to: '/admin/question-bank', label: 'Banca de întrebări', icon: Library },
    { to: '/admin/greseli-tipice', label: 'Greșeli tipice', icon: Tags },
    { to: '/admin/journal', label: 'Jurnal', icon: History, count: 'feedback', also: ['/admin/usage', '/admin/feedback'] },
    { to: '/admin/scoli', label: 'Școli', icon: Building2 },
  ],
  // The chapter pages as the students see them (editing them is an admin's job). The photo import is under Teste → Test
  // nou (and in the search).
  TEACHER: [
    { to: '/capitole', label: 'Capitole EN', icon: BookOpen, also: ['/dictionar'] },
    { to: '/admin/question-bank', label: 'Banca de întrebări', icon: Library },
    { to: '/admin/greseli-tipice', label: 'Greșeli tipice', icon: Tags },
  ],
}

export function secondaryNavItems(role: Role): NavItem[] {
  return MORE[role]
}

/** One page of the student's "Exersez" area: a row of its page, with a line saying when to use it. */
export interface PracticePage {
  to: string
  label: string
  text: string
  icon: LucideIcon
  testId: string
}

/** What "Exersez" holds, the daily one first. */
export const PRACTICE_PAGES: PracticePage[] = [
  { to: '/review', label: 'Recapitulare', text: 'Câteva întrebări pe zi din ce ai greșit, ca să nu uiți.', icon: RotateCcw, testId: 'my-review' },
  { to: '/caiet-greseli', label: 'Caiet de greșeli', text: 'Toate greșelile tale, cu rezolvarea, de reluat până le știi.', icon: NotebookPen, testId: 'my-mistakes' },
  { to: '/capitole', label: 'Capitole EN', text: 'Lecții, modele rezolvate și exerciții pe capitole.', icon: BookOpen, testId: 'en-chapters' },
  { to: '/fisa-formule', label: 'Fișa de formule', text: 'Formulele salvate de tine, de citit sau de repetat.', icon: Sigma, testId: 'my-formulas' },
  { to: '/dictionar', label: 'Dicționar', text: 'Ce înseamnă un cuvânt din lecții sau dintr-un enunț.', icon: BookA, testId: 'my-glossary' },
  { to: '/calcul-rapid', label: 'Calcul rapid', text: 'Un minut de calcule în minte, cu recordul tău.', icon: Timer, testId: 'my-mental-math' },
  { to: '/content', label: 'Conținut', text: 'Cărțile și exercițiile puse de profesor pentru clasa ta.', icon: Library, testId: 'my-content' },
]

/** The student's pages that are inside a menu link, not links themselves: the search (Ctrl+K) still finds each. */
export const STUDENT_INNER_PAGES: { to: string; label: string }[] = [
  ...PRACTICE_PAGES.map(({ to, label }) => ({ to, label })),
  { to: '/simulare', label: 'Simulare EN' },
  { to: '/plan', label: 'Planul EN' },
  { to: '/anul-meu', label: 'Anul tău în cifre' },
  { to: '/calendar', label: 'Calendar' },
]

/** Whether `item` is the link of the page at `pathname` (its own address, a sub-page, or one it groups). */
export function isNavActive(item: NavItem, pathname: string): boolean {
  if (pathname === item.to) return true
  // Every address starts with "/", so Acasă matches only itself and the pages it names.
  return [...(item.to === '/' ? [] : [item.to]), ...(item.also ?? [])].some((p) => pathname === p || pathname.startsWith(`${p}/`))
}

/** The main navigation of one role, in the order it is shown. */
export function navItems(role: Role): NavItem[] {
  return NAV[role]
}

/** One titled group of the side menu; `title` null = no heading (a role with few links). */
export interface NavGroup {
  title: string | null
  items: NavItem[]
}

/**
 * How the side menu groups a role's links, by address: short groups (at most 7) with a heading read faster than one
 * long column. The tab bar and the search keep NAV's order.
 */
const SIDE_GROUPS: Partial<Record<Role, { title: string | null; paths: string[] }[]>> = {
  ADMIN: [
    { title: 'Lucru', paths: ['/', '/admin/quizzes', '/admin/grading', '/mesaje', '/calendar'] },
    { title: 'Clasă', paths: ['/admin/content', '/admin/students'] },
  ],
  TEACHER: [
    { title: 'Lucru', paths: ['/', '/admin/quizzes', '/admin/grading', '/mesaje', '/calendar'] },
    { title: 'Clasă', paths: ['/admin/content', '/admin/students'] },
  ],
}

/** The side menu's groups for a role. A link no group names still shows, at the end of the last group. */
export function sideNavGroups(role: Role): NavGroup[] {
  const items = NAV[role]
  const groups = SIDE_GROUPS[role]
  if (!groups) return [{ title: null, items }]
  const byPath = new Map(items.map((item) => [item.to, item]))
  const result: NavGroup[] = groups.map((g) => ({
    title: g.title,
    items: g.paths.map((p) => byPath.get(p)).filter((item): item is NavItem => item !== undefined),
  }))
  const placed = new Set(groups.flatMap((g) => g.paths))
  result[result.length - 1].items.push(...items.filter((item) => !placed.has(item.to)))
  return result.filter((g) => g.items.length > 0)
}

/** Whether the role has more than one page to go between - a single link (the parent's Acasă) needs no menu. */
export function hasNavigation(role: Role): boolean {
  return NAV[role].length > 1
}

/** How many tabs fit across a phone: with more links, the last tab becomes "Mai mult". */
const TAB_BAR_SIZE = 5

/**
 * The phone's tab bar: every link when they all fit (the student's five do), otherwise the first four plus a
 * "Mai mult" menu with the rest and, under a line (`rare`), the pages the computer's side menu keeps there.
 */
export function tabBarItems(role: Role): { main: NavItem[]; more: NavItem[]; rare: NavItem[] } {
  const items = NAV[role]
  const rare = MORE[role]
  if (items.length <= TAB_BAR_SIZE && rare.length === 0) return { main: items, more: [], rare }
  return { main: items.slice(0, TAB_BAR_SIZE - 1), more: items.slice(TAB_BAR_SIZE - 1), rare }
}
