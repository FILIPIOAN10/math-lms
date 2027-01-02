import { lazy, Suspense, useEffect, useId, useRef, useState } from 'react'
import { ChevronsUpDown, Ellipsis, LogOut, MessageSquareWarning, Moon, Search, Sparkles, Sun, UserRound } from 'lucide-react'
import { Menu } from '@base-ui/react/menu'
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { NotificationBell } from '@/components/NotificationBell'
import { useAuth } from '@/context/AuthContext'
import { completeTour, type Role } from '@/lib/api'
import { useCountsFollowPages, useFeedback, useGradingQueue, useMessageUnreadCount, useMyAttempts, usePendingUsers } from '@/lib/queries'
import { queryKeys } from '@/lib/queryKeys'
import { initials, roCount } from '@/lib/format'
import {
  hasNavigation,
  isNavActive,
  isStaff,
  sideNavGroups,
  roleLabel,
  secondaryNavItems,
  tabBarItems,
  type NavCount,
  type NavGroup,
  type NavItem,
} from '@/lib/roles'
import { chooseTheme } from '@/lib/theme'
import { isNewPage } from '@/lib/shell'
import { tourAllowedOn, tourSteps } from '@/lib/tour'
import { track } from '@/lib/usage'
import { cn } from '@/lib/utils'
import { hasUnreadNews, markNewsRead } from '@/lib/whatsNew'
import { LoadingCards } from '@/components/LoadingCards'
import { PageRetryContext } from '@/lib/pageRetry'

// Not needed for the first paint: each loads when it is first shown (Ctrl+K, the first visit's tour, a student's page).
const CommandPalette = lazy(() => import('@/components/CommandPalette').then((m) => ({ default: m.CommandPalette })))
const GuidedTour = lazy(() => import('@/components/GuidedTour').then((m) => ({ default: m.GuidedTour })))
const FeedbackDialog = lazy(() => import('@/components/FeedbackDialog').then((m) => ({ default: m.FeedbackDialog })))
const WhatsNewDialog = lazy(() => import('@/components/WhatsNewDialog').then((m) => ({ default: m.WhatsNewDialog })))
const StudentTutorBox = lazy(() => import('@/components/StudentTutorBox').then((m) => ({ default: m.StudentTutorBox })))

type Counts = Record<NavCount, number | null>

/** What the numbers next to the links are read from: the same answers the pages show (the teacher's home, Corectură). */
const NAV_COUNT_KEYS = [
  queryKeys.grading.queue('SUBMITTED'),
  queryKeys.users.pending(),
  queryKeys.student.attempts(),
  queryKeys.messages.unread(),
  queryKeys.feedback.list('NEW'),
] as const

/**
 * The numbers next to the links: the teacher's work queue sizes, the student's new grades (S3), unread messages. Read
 * from the shared cache: a page change asks again only for an old number (over 30 s, or after a save), and a page that
 * says a count changed has it asked for at once, so the number drops as soon as the teacher comes back from grading or
 * the student opens the result. Only hints: until a call succeeds the link simply shows no number.
 */
function useNavCounts(role: Role | null, pathname: string): Counts {
  const staff = isStaff(role)
  const grading = useGradingQueue('SUBMITTED', staff).data
  // Approving accounts is an admin's job: a teacher has no such count.
  const pending = usePendingUsers(role === 'ADMIN').data
  const attempts = useMyAttempts(role === 'STUDENT').data
  const messages = useMessageUnreadCount(role !== null).data
  const feedback = useFeedback('NEW', role === 'ADMIN').data
  useCountsFollowPages(pathname, NAV_COUNT_KEYS)
  return {
    grading: staff ? (grading?.length ?? null) : null,
    pending: role === 'ADMIN' ? (pending?.length ?? null) : null,
    newResults: role === 'STUDENT' ? (attempts?.filter((a) => a.newResult).length ?? null) : null,
    messages: role ? (messages ?? null) : null,
    feedback: role === 'ADMIN' ? (feedback?.length ?? null) : null,
  }
}

const COUNT_WORDS: Record<NavCount, (n: number) => string> = {
  grading: (n) => `${roCount(n, 'lucrare', 'lucrări')} de corectat`,
  pending: (n) => `${roCount(n, 'cont', 'conturi')} de aprobat`,
  newResults: (n) => roCount(n, 'notă nouă', 'note noi'),
  messages: (n) => roCount(n, 'mesaj necitit', 'mesaje necitite'),
  feedback: (n) => `${roCount(n, 'mesaj', 'mesaje')} despre ce nu merge`,
}

/** The number on a link: seen as a badge, heard as words ("Corectură, 3 lucrări de corectat"). */
function CountBadge({ kind, n, className }: { kind: NavCount; n: number | null; className?: string }) {
  if (!n) return null
  return (
    <>
      <span
        aria-hidden="true"
        className={cn('ml-1.5 rounded-full bg-destructive px-1.5 text-xs font-semibold text-white', className)}
      >
        {n}
      </span>
      <span className="sr-only">, {COUNT_WORDS[kind](n)}</span>
    </>
  )
}

const TAB_CLASS =
  'relative flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-xs leading-tight font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset'

/** The icon of a tab, on a pill when it is the current page (the colour alone would be easy to miss). */
function TabIcon({ icon: Icon, current }: { icon: NavItem['icon']; current: boolean }) {
  return (
    <span className={cn('rounded-full px-4 py-0.5 transition-colors', current && 'bg-primary/10')}>
      <Icon aria-hidden="true" className="size-5" strokeWidth={current ? 2.25 : 1.75} />
    </span>
  )
}

/**
 * The phone's navigation: a tab bar at the bottom, where the thumb is, instead of a row of links under the name that
 * scrolls sideways and hides the last ones. With more links than fit, the last tab opens "Mai mult" with the rest
 * and the rarer pages; it closes on Escape, on a tap outside it, and once a page is picked.
 */
function TabBar({ role, counts, pathname }: { role: Role; counts: Counts; pathname: string }) {
  const { main, more, rare } = tabBarItems(role)
  const [open, setOpen] = useState(false)
  const menuId = useId()
  const bar = useRef<HTMLDivElement>(null)
  const moreButton = useRef<HTMLButtonElement>(null)
  // As in the side menu: on a rarer page its own link is the current one, not the link that groups it.
  const rareActive = rare.some((item) => isNavActive(item, pathname))
  const currentInMore = rareActive || more.some((item) => isNavActive(item, pathname))

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      moreButton.current?.focus()
    }
    const onPointer = (e: PointerEvent) => {
      if (!bar.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onPointer)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onPointer)
    }
  }, [open])

  return (
    <nav
      aria-label="Meniu principal"
      className="fixed inset-x-0 bottom-0 z-20 border-t bg-background/85 pb-[env(safe-area-inset-bottom)] backdrop-blur supports-[backdrop-filter]:bg-background/70 md:hidden"
    >
      <div ref={bar} className="relative mx-auto flex max-w-lg">
        {main.map((item) => {
          const current = !rareActive && isNavActive(item, pathname)
          return (
            <Link
              key={item.to}
              to={item.to}
              data-tour={item.to}
              aria-current={current ? 'page' : undefined}
              className={cn(TAB_CLASS, current ? 'text-primary' : 'text-muted-foreground')}
            >
              <TabIcon icon={item.icon} current={current} />
              <span className="max-w-full truncate px-0.5">{item.short ?? item.label}</span>
              {item.count && (
                <CountBadge
                  kind={item.count}
                  n={counts[item.count]}
                  className="absolute top-1 left-1/2 ml-2 min-w-4 px-1 text-center text-[10px] leading-4"
                />
              )}
            </Link>
          )
        })}
        {more.length + rare.length > 0 && (
          <>
            <button
              ref={moreButton}
              type="button"
              aria-expanded={open}
              aria-controls={menuId}
              data-tour="more"
              data-current={currentInMore ? 'true' : undefined}
              onClick={() => setOpen((o) => !o)}
              className={cn(TAB_CLASS, currentInMore || open ? 'text-primary' : 'text-muted-foreground')}
            >
              <TabIcon icon={Ellipsis} current={currentInMore} />
              <span>Mai mult</span>
            </button>
            {open && (
              <ul
                id={menuId}
                aria-label="Mai mult"
                className="absolute right-2 bottom-full mb-2 max-h-[70vh] min-w-48 overflow-y-auto rounded-xl border bg-popover p-1 text-popover-foreground shadow-lg"
              >
                {[...more, ...rare].map((item) => {
                  const isRare = rare.includes(item)
                  const current = (isRare || !rareActive) && isNavActive(item, pathname)
                  return (
                    <li key={item.to} className={cn(more.length > 0 && item === rare[0] && 'mt-1 border-t pt-1')}>
                      <Link
                        to={item.to}
                        aria-current={current ? 'page' : undefined}
                        onClick={() => setOpen(false)}
                        className={cn(
                          'flex h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50',
                          current && 'bg-primary/10 text-primary',
                        )}
                      >
                        <item.icon aria-hidden="true" className="size-5 text-muted-foreground" />
                        {item.label}
                        {item.count && <CountBadge kind={item.count} n={counts[item.count]} className="ml-auto" />}
                      </Link>
                    </li>
                  )
                })}
              </ul>
            )}
          </>
        )}
      </div>
    </nav>
  )
}

/** A side-menu link: on a tablet's rail only its icon (centred, the name in `title` and for screen readers), on a
 * computer icon and name. */
const SIDE_LINK =
  'relative flex h-10 shrink-0 items-center justify-center rounded-lg text-sm font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 lg:h-9 lg:justify-start lg:gap-3 lg:px-3 touch:h-11'
/** 20px on the rail, where the icon is all there is; 18px beside a name. */
const SIDE_ICON = 'size-5 shrink-0 lg:size-[18px]'
/** A group's heading in the side menu; on the rail a thin line stands for it. */
const GROUP_TITLE = 'hidden px-3 pb-1 text-xs font-semibold tracking-wider text-muted-foreground uppercase lg:block'
/** The name next to a side-menu icon: hidden on the tablet's rail, where the icon stands alone. */
const SIDE_LABEL = 'md:max-lg:sr-only'
/** A count on the rail sits on the icon's corner; beside a name it goes to the right edge. */
const SIDE_COUNT = 'absolute top-0.5 right-1 ml-0 min-w-4 px-1 text-center text-[10px] leading-4 lg:static lg:ml-auto lg:min-w-0 lg:px-1.5 lg:text-xs'
/** One group of the side menu: its heading, if it has one, over its links. */
function SideGroup({ group, first, pathname, counts, moreActive }: {
  group: NavGroup
  first: boolean
  pathname: string
  counts: Counts
  moreActive: boolean
}) {
  const title = group.title
  return (
    <div
      role={title ? 'group' : undefined}
      aria-label={title ?? undefined}
      className={cn('flex flex-col gap-0.5', !first && 'mt-2 border-t pt-2 lg:mt-4 lg:border-t-0 lg:pt-0')}
    >
      {title && <p aria-hidden="true" className={GROUP_TITLE}>{title}</p>}
      {group.items.map((item) => {
        const active = !moreActive && isNavActive(item, pathname)
        return (
          <Link
            key={item.to}
            to={item.to}
            data-testid={item.testId}
            data-tour={item.to}
            aria-current={active ? 'page' : undefined}
            title={item.label}
            className={cn(SIDE_LINK, active ? SIDE_ACTIVE : SIDE_IDLE)}
          >
            <item.icon aria-hidden="true" className={SIDE_ICON} />
            <span className={SIDE_LABEL}>{item.label}</span>
            {item.count && <CountBadge kind={item.count} n={counts[item.count]} className={SIDE_COUNT} />}
          </Link>
        )
      })}
    </div>
  )
}

/** Light or dark in one press; "follow the system" stays in Contul meu. */
function ThemeToggle({ className }: { className?: string }) {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'))
  return (
    <Button
      variant="ghost"
      size="icon"
      className={className}
      aria-label="Temă întunecată"
      aria-pressed={dark}
      title={dark ? 'Treci la tema luminoasă' : 'Treci la tema întunecată'}
      onClick={() => {
        chooseTheme(dark ? 'light' : 'dark')
        setDark(!dark)
      }}
    >
      {dark ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
    </Button>
  )
}

const MENU_ITEM =
  'flex cursor-default items-center gap-2 rounded-md px-2.5 py-1.5 outline-none select-none data-[highlighted]:bg-muted [&_svg]:size-4 [&_svg]:text-muted-foreground'

/**
 * The account corner of the side menu on a computer: the initials, name and role open a menu with "Contul meu", the
 * theme, „Ce e nou” (a dot until the latest is read), „Spune-ne ce nu merge” and "Ieșire" - one tidy row pinned at the
 * bottom instead of a link and two loose buttons.
 */
function AccountMenu({ fullName, role, onNews, onFeedback, onLogout }: {
  fullName: string
  role: Role
  onNews: () => void
  onFeedback?: () => void
  onLogout: () => void
}) {
  const navigate = useNavigate()
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'))
  const [unreadNews, setUnreadNews] = useState(() => hasUnreadNews(role))
  return (
    <Menu.Root>
      <Menu.Trigger
        data-testid="account-menu"
        data-tour="account"
        aria-label={`Contul meu: ${fullName}${unreadNews ? ', ai noutăți necitite' : ''}`}
        className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left leading-tight outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 data-[popup-open]:bg-muted"
      >
        <span aria-hidden="true" className="relative flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
          {initials(fullName)}
          {unreadNews && <span data-testid="news-dot" className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-destructive ring-2 ring-background" />}
        </span>
        <span aria-hidden="true" className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{fullName}</span>
          <span className="block text-xs text-muted-foreground">{roleLabel(role)}</span>
        </span>
        <ChevronsUpDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner side="top" align="start" sideOffset={6} className="z-50">
          <Menu.Popup className="w-52 rounded-lg bg-popover p-1 text-sm text-popover-foreground shadow-lg ring-1 ring-foreground/10 outline-none">
            <Menu.Item className={MENU_ITEM} onClick={() => navigate('/account')}>
              <UserRound aria-hidden="true" />
              Contul meu
            </Menu.Item>
            <Menu.Item
              className={MENU_ITEM}
              data-testid="theme-menu-item"
              onClick={() => {
                chooseTheme(dark ? 'light' : 'dark')
                setDark(!dark)
              }}
            >
              {dark ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
              Temă {dark ? 'luminoasă' : 'întunecată'}
            </Menu.Item>
            <Menu.Item
              className={MENU_ITEM}
              onClick={() => {
                setUnreadNews(false)
                onNews()
              }}
            >
              <Sparkles aria-hidden="true" />
              Ce e nou
              {unreadNews && (
                <>
                  <span aria-hidden="true" className="ml-auto size-2 rounded-full bg-destructive" />
                  <span className="sr-only">, necitit</span>
                </>
              )}
            </Menu.Item>
            {onFeedback && (
              <Menu.Item className={MENU_ITEM} onClick={onFeedback}>
                <MessageSquareWarning aria-hidden="true" />
                Spune-ne ce nu merge
              </Menu.Item>
            )}
            <Menu.Separator className="my-1 h-px bg-border" />
            <Menu.Item className={MENU_ITEM} data-testid="logout" onClick={onLogout}>
              <LogOut aria-hidden="true" />
              Ieșire
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}

/** The current side-menu link: tinted, bold, and a bar on its left edge (the tint alone was easy to miss). */
const SIDE_ACTIVE = 'bg-primary/10 text-primary font-semibold shadow-[inset_3px_0_0_var(--color-primary)]'
const SIDE_IDLE = 'text-muted-foreground hover:bg-muted hover:text-foreground'

/** Plays the page's short fade-in when the user moves to another page (only when motion is welcome, see index.css). */
function usePageEnter(pathname: string) {
  const ref = useRef<HTMLDivElement>(null)
  const last = useRef(pathname)
  useEffect(() => {
    const el = ref.current
    if (!el || !isNewPage(last.current, pathname)) {
      last.current = pathname
      return
    }
    last.current = pathname
    el.classList.remove('page-in')
    void el.offsetWidth // restart the animation
    el.classList.add('page-in')
  }, [pathname])
  return ref
}

/** Counts each page opened, the first one too; a page and one inside it (Capitole, then a chapter) count apart. */
function usePageViews(pathname: string, signedIn: boolean) {
  const counted = useRef<string | null>(null)
  useEffect(() => {
    if (!signedIn || counted.current === pathname) return
    counted.current = pathname
    track('PAGE_VIEW', pathname)
  }, [pathname, signedIn])
}

/**
 * The frame around every signed-in page: the app name, the role's main links (the current one marked) and the
 * account with the logout button. Who may see a page is still decided by the route guard inside, so with nobody
 * (or a not-yet-approved account) signed in this renders only the page and lets the guard redirect.
 *
 * One header, three shapes: on a computer (`lg`) it is a 240px side menu - the links in a column, the rarer pages under
 * "Mai mult" (only the links scroll), and the account pinned at the bottom, its menu holding the theme and "Ieșire"; on
 * a tablet (`md`) the same column as a 64px rail of icons, each name in its `title` and for screen readers, so the page
 * keeps its width; on a phone a top bar and the tab bar at the bottom (TabBar). Ctrl+K (or the search button) opens the
 * search.
 */
export function AppShell() {
  const { user, logout, refreshUser } = useAuth()
  const { pathname } = useLocation()
  // Finished or skipped in this visit: hidden at once, before the server's answer. Once the server says it is seen the
  // flag goes back, so "Arată din nou turul" (which resets it there) shows it again.
  const [tourDismissed, setTourDismissed] = useState(false)
  if (tourDismissed && user?.tourCompleted) setTourDismissed(false)
  // "Reîncearcă" on a page that could not load: a new key remounts it, and it fetches what it shows again.
  const [retries, setRetries] = useState(0)
  const [searching, setSearching] = useState(false)
  // The palette's chunk loads at the first Ctrl+K; from then on it stays mounted (adjusting state during render).
  const [paletteMounted, setPaletteMounted] = useState(false)
  if (searching && !paletteMounted) setPaletteMounted(true)
  // „Spune-ne ce nu merge”: mounted at its first opening and kept, like the palette, so what was typed is not lost.
  const [tellingUs, setTellingUs] = useState(false)
  const [feedbackMounted, setFeedbackMounted] = useState(false)
  const openFeedback = pathname.endsWith('/take') ? undefined : () => {
    setFeedbackMounted(true)
    setTellingUs(true)
  }
  const [news, setNews] = useState<'never' | 'open' | 'closed'>('never')
  function openNews() {
    if (user?.role) markNewsRead(user.role)
    setNews('open')
  }
  const pageRef = usePageEnter(pathname)
  // A new page: focus goes to its content, so a screen reader starts there and Tab does not begin again in the menu.
  // A page that already put the focus somewhere of its own (a search box, the first answer) keeps it.
  const mainRef = useRef<HTMLElement>(null)
  const previousPathname = useRef(pathname)
  useEffect(() => {
    if (previousPathname.current === pathname) return
    previousPathname.current = pathname
    if (mainRef.current?.contains(document.activeElement)) return
    mainRef.current?.focus({ preventScroll: true })
  }, [pathname])
  // A student without the agreement only ever sees „not found” in this frame: no menu, whose pages would not open.
  const signedIn = user !== null && user.status === 'ACTIVE' && user.role !== null && !user.consentNeeded
  usePageViews(pathname, signedIn)
  // F8: before two-step sign-in is set up every staff count would be a 403, so none are asked for.
  const counts = useNavCounts(signedIn && !user.twoFactorSetupRequired ? user.role : null, pathname)

  useEffect(() => {
    if (!signedIn) return
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setSearching(true)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [signedIn])

  if (!signedIn || !user.role) {
    return <Outlet />
  }
  const withNav = hasNavigation(user.role)
  const more = secondaryNavItems(user.role)
  // On a rarer page its own link is the current one, not the main link that groups it (Clase for Capitole EN).
  const moreActive = more.some((item) => isNavActive(item, pathname))

  return (
    <div className="min-h-screen paper-grid">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-background focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-foreground focus:outline-none focus:ring-3 focus:ring-ring/50"
        onClick={(event) => {
          event.preventDefault()
          mainRef.current?.focus()
        }}
      >
        Sari la conținut
      </a>
      <header className="sticky top-0 z-20 border-b bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/70 md:fixed md:inset-y-0 md:left-0 md:w-16 md:border-r md:border-b-0 lg:w-60">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-2 gap-y-1 px-4 py-2 sm:gap-x-3 md:h-full md:min-h-0 md:max-w-none md:flex-col md:flex-nowrap md:items-stretch md:gap-1 md:px-2 md:py-3 lg:px-4 lg:py-4">
          <Link to="/" title="Math LMS" className="flex items-center gap-2 text-base font-semibold md:justify-center md:pb-2 lg:justify-start lg:px-3 lg:pt-1 lg:pb-3">
            <span aria-hidden="true" className="hero-surface flex size-7 items-center justify-center rounded-lg text-xs font-bold text-white">
              x²
            </span>
            <span className={SIDE_LABEL}>Math LMS</span>
          </Link>
          {/* The search and the bell: on the right of the top bar, side by side at the top of the side menu. */}
          <div className="ml-auto flex items-center gap-1 md:mb-2 md:ml-0 md:flex-col lg:flex-row">
            <button
              type="button"
              onClick={() => setSearching(true)}
              aria-label="Caută"
              aria-keyshortcuts="Control+K"
              data-testid="open-search"
              className="flex size-11 items-center justify-center rounded-lg text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 md:size-10 lg:h-9 lg:w-auto lg:min-w-0 lg:flex-1 lg:justify-start lg:gap-2 lg:bg-muted lg:px-3 lg:text-sm touch:min-h-11 touch:min-w-11"
            >
              <Search aria-hidden="true" className="size-4 shrink-0" />
              <span aria-hidden="true" className="hidden flex-1 text-left lg:inline">Caută…</span>
              <kbd aria-hidden="true" className="hidden rounded border bg-background px-1.5 text-xs lg:inline">Ctrl K</kbd>
            </button>
            {/* F8: before two-step sign-in is set up the staff's API answers 403, so the bell waits too. */}
            {!user.twoFactorSetupRequired && <NotificationBell />}
          </div>
          {/* On a computer only this part scrolls, so the account below stays in view on a short window; under lg the
              wrapper is `contents` and the links keep their place in the top bar. */}
          <div className="contents md:-mx-1 md:flex md:min-h-0 md:flex-1 md:flex-col md:gap-1 md:overflow-y-auto md:px-1">
          {withNav && (
            <nav
              aria-label="Navigare principală"
              className="hidden md:flex md:flex-col md:gap-1"
            >
              {sideNavGroups(user.role).map((group, gi) => (
                <SideGroup key={group.title ?? 'main'} group={group} first={gi === 0}
                           pathname={pathname} counts={counts} moreActive={moreActive} />
              ))}
            </nav>
          )}
          {more.length > 0 && (
            <nav aria-label="Mai mult" className="hidden md:mt-2 md:flex md:flex-col md:gap-1 md:border-t md:pt-2 lg:mt-4 lg:border-t-0 lg:pt-0">
              <p aria-hidden="true" className={GROUP_TITLE}>Mai mult</p>
              {more.map((item) => {
                const active = isNavActive(item, pathname)
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    aria-current={active ? 'page' : undefined}
                    title={item.label}
                    className={cn(SIDE_LINK, active ? SIDE_ACTIVE : SIDE_IDLE)}
                  >
                    <item.icon aria-hidden="true" className={SIDE_ICON} />
                    <span className={SIDE_LABEL}>{item.label}</span>
                    {item.count && <CountBadge kind={item.count} n={counts[item.count]} className={SIDE_COUNT} />}
                  </Link>
                )
              })}
            </nav>
          )}
          </div>
          <div className="flex items-center gap-2 md:shrink-0 md:flex-col md:items-stretch md:border-t md:pt-3">
            <div className="hidden lg:block">
              <AccountMenu fullName={user.fullName} role={user.role} onNews={openNews} onFeedback={openFeedback} onLogout={logout} />
            </div>
            {/* Tablet: the account link, the theme and "Ieșire" one under another on the rail. Phone: only the account link. */}
            <Link
              to="/account"
              title="Contul meu"
              data-tour="account"
              className="flex items-center gap-2 rounded-lg px-2 py-1 leading-tight outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 md:justify-center lg:hidden"
            >
              <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                {initials(user.fullName)}
              </span>
              {/* On a phone and on the rail the round initials stand for the account: the words would not fit. */}
              <span className="sr-only sm:max-md:hidden">Contul meu</span>
              <span className="hidden min-w-0 text-right sm:max-md:block">
                <span className="sr-only">Contul meu: </span>
                <span className="block truncate text-sm font-medium">{user.fullName}</span>
                <span className="block text-xs text-muted-foreground">{roleLabel(user.role)}</span>
              </span>
            </Link>
            <div className="flex items-center gap-1 max-md:hidden md:flex-col lg:hidden">
              {/* On a phone both the theme and "Ieșire" are in Contul meu: the top bar keeps room for the page. */}
              <ThemeToggle />
              <Button variant="outline" size="sm" onClick={logout} data-testid="logout" title="Ieșire" className="md:size-9 md:px-0 touch:size-11">
                <LogOut aria-hidden="true" className="hidden md:block" />
                <span className="md:sr-only">Ieșire</span>
              </Button>
            </div>
          </div>
        </div>
      </header>
      {/* On a phone the bottom padding keeps the end of every page clear of the tab bar; on a tablet and a computer
          the left one keeps it clear of the rail or the side menu. */}
      <main id="main" ref={mainRef} tabIndex={-1} className={cn('outline-none md:pl-16 lg:pl-60', withNav && 'pb-[calc(3.5rem+env(safe-area-inset-bottom))] md:pb-0')}>
        {/* The header stays put while the next page's code downloads. */}
        <Suspense fallback={<div className="mx-auto max-w-3xl p-4"><LoadingCards /></div>}>
          <PageRetryContext.Provider value={() => setRetries((n) => n + 1)}>
            <div ref={pageRef}>
              <Outlet key={retries} />
            </div>
          </PageRetryContext.Provider>
        </Suspense>
      </main>
      {/* Mounted at the first Ctrl+K and kept: closing still animates and the loaded search list stays. */}
      {paletteMounted && (
        <Suspense fallback={null}>
          <CommandPalette role={user.role} open={searching} onClose={() => setSearching(false)} onFeedback={openFeedback} />
        </Suspense>
      )}
      {feedbackMounted && (
        <Suspense fallback={null}>
          <FeedbackDialog open={tellingUs} onClose={() => setTellingUs(false)} page={pathname} />
        </Suspense>
      )}
      {news !== 'never' && (
        <Suspense fallback={null}>
          <WhatsNewDialog role={user.role} open={news === 'open'} onClose={() => setNews('closed')} />
        </Suspense>
      )}
      {withNav && <TabBar role={user.role} counts={counts} pathname={pathname} />}
      {/* A4: the first visit's tour, once per account (V88); never over a test being taken. */}
      {user.tourCompleted === false && !tourDismissed && !user.twoFactorSetupRequired && tourAllowedOn(pathname) && (
        <Suspense fallback={null}>
          <GuidedTour
            steps={tourSteps(user.role)}
            onDone={() => {
              setTourDismissed(true)
              completeTour().then(refreshUser).catch(() => undefined)
            }}
          />
        </Suspense>
      )}
      {/* The student's AI box ("Nu înțeleg…"): renders nothing while the server has it switched off. */}
      {user.role === 'STUDENT' && !pathname.endsWith('/take') && (
        <Suspense fallback={null}>
          <StudentTutorBox />
        </Suspense>
      )}
    </div>
  )
}
