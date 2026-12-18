import { BookOpen, Building2, NotebookPen, Sigma, CalendarCheck, CalendarDays, ClipboardList, History, House, Library, MessageCircle, PenLine, RotateCcw, School, Tags, Timer, TrendingUp, Users, type LucideIcon } from 'lucide-react'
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

/** Which count a link carries: the teacher's work queue, or the student's new grades (S3). */
export type NavCount = 'grading' | 'pending' | 'newResults' | 'messages'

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
    { to: '/', label: 'Acasă', icon: House },
    { to: '/quizzes', label: 'Testele mele', short: 'Teste', icon: ClipboardList, count: 'newResults' },
    { to: '/review', label: 'Recapitulare', short: 'Recap.', icon: RotateCcw },
    { to: '/mesaje', label: 'Mesaje', short: 'Mesaje', icon: MessageCircle, count: 'messages' },
    { to: '/calendar', label: 'Calendar', icon: CalendarDays },
    { to: '/caiet-greseli', label: 'Caiet de greșeli', short: 'Greșeli', icon: NotebookPen, testId: 'my-mistakes' },
    { to: '/fisa-formule', label: 'Fișa de formule', short: 'Formule', icon: Sigma, testId: 'my-formulas' },
    { to: '/content', label: 'Conținut', icon: Library },
    { to: '/simulare', label: 'Simulare EN', short: 'Simulare', icon: Timer, testId: 'my-simulations' },
    { to: '/plan', label: 'Planul EN', short: 'Plan', icon: CalendarCheck, testId: 'my-plan' },
    { to: '/capitole', label: 'Capitole EN', icon: BookOpen, testId: 'en-chapters' },
    { to: '/progress', label: 'Progresul meu', short: 'Progres', icon: TrendingUp, testId: 'my-progress' },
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
 * The pages a role opens rarely, under "Mai mult" in the computer's side menu (and in the search, Ctrl+K): kept out
 * of the main links so those stay five. A student's and a parent's pages all fit the main links.
 */
const MORE: Record<Role, NavItem[]> = {
  STUDENT: [],
  PARENT: [],
  PRINCIPAL: [],
  ADMIN: [
    { to: '/admin/en-chapters', label: 'Capitole EN', icon: BookOpen },
    { to: '/admin/question-bank', label: 'Banca de întrebări', icon: Library },
    { to: '/admin/greseli-tipice', label: 'Greșeli tipice', icon: Tags },
    { to: '/admin/journal', label: 'Jurnal', icon: History },
    { to: '/admin/scoli', label: 'Școli', icon: Building2 },
  ],
  // The chapter pages as the students see them (editing them is an admin's job). The photo import is under Teste → Test
  // nou (and in the search).
  TEACHER: [
    { to: '/capitole', label: 'Capitole EN', icon: BookOpen },
    { to: '/admin/question-bank', label: 'Banca de întrebări', icon: Library },
    { to: '/admin/greseli-tipice', label: 'Greșeli tipice', icon: Tags },
  ],
}

export function secondaryNavItems(role: Role): NavItem[] {
  return MORE[role]
}

/** Whether `item` is the link of the page at `pathname` (its own address, a sub-page, or one it groups). */
export function isNavActive(item: NavItem, pathname: string): boolean {
  if (item.to === '/') return pathname === '/'
  return [item.to, ...(item.also ?? [])].some((p) => pathname === p || pathname.startsWith(`${p}/`))
}

/** The main navigation of one role, in the order it is shown. */
export function navItems(role: Role): NavItem[] {
  return NAV[role]
}

/** One titled group of the side menu; `title` null = no heading (a role with few links). */
export interface NavGroup {
  title: string | null
  items: NavItem[]
  /** The heading is a button that shows or hides the links (the student's rarer pages). */
  collapsible?: boolean
}

/**
 * How the side menu groups a role's links, by address: short groups (at most 7) with a heading read faster than one
 * long column. The tab bar and the search keep NAV's order.
 */
const SIDE_GROUPS: Partial<Record<Role, { title: string | null; paths: string[]; collapsible?: boolean }[]>> = {
  // The student's daily pages stay in view, their progress too (it is about every test, not only the EN); the rest sit
  // in two groups that open on a click.
  STUDENT: [
    { title: null, paths: ['/', '/quizzes', '/review', '/progress', '/mesaje', '/calendar'] },
    { title: 'Exersez', collapsible: true, paths: ['/caiet-greseli', '/fisa-formule', '/content'] },
    { title: 'Examen EN', collapsible: true, paths: ['/simulare', '/plan', '/capitole'] },
  ],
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
    ...(g.collapsible ? { collapsible: true } : {}),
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
 * The phone's tab bar: every link when they all fit, otherwise the first four plus a "Mai mult" menu with the rest
 * (for the student: Calendar and the pages of the Exersez and Examen EN groups).
 */
export function tabBarItems(role: Role): { main: NavItem[]; more: NavItem[] } {
  const items = NAV[role]
  if (items.length <= TAB_BAR_SIZE) return { main: items, more: [] }
  return { main: items.slice(0, TAB_BAR_SIZE - 1), more: items.slice(TAB_BAR_SIZE - 1) }
}
