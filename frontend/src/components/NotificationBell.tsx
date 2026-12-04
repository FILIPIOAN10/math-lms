import { useCallback, useEffect, useState } from 'react'
import { Award, Bell, BookOpen, CalendarClock, CalendarRange, CheckCheck, FileCheck2, FileText, Inbox, Megaphone, MessageCircle, Sparkles, UserPlus, type LucideIcon } from 'lucide-react'
import { Menu } from '@base-ui/react/menu'
import { useLocation, useNavigate } from 'react-router-dom'
import {
  getUnreadNotificationCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type AppNotification,
  type NotificationType,
} from '@/lib/api'
import { relativeTime, roCount } from '@/lib/format'
import { NAV_COUNTS_CHANGED } from '@/lib/roles'
import { cn } from '@/lib/utils'
import { LoadingRows } from '@/components/LoadingCards'

/** How often the number is asked for again while the tab is in view. */
const POLL_MS = 60_000

const ICONS: Record<NotificationType, LucideIcon> = {
  RESULT_READY: FileCheck2,
  ASSIGNMENT_NEW: BookOpen,
  ASSIGNMENT_DUE_SOON: CalendarClock,
  SUBMISSION_RECEIVED: Inbox,
  ACCOUNT_PENDING: UserPlus,
  FOLLOWUP_ASSIGNED: Sparkles,
  BADGE_EARNED: Award,
  WEEKLY_DIGEST: CalendarRange,
  ANNOUNCEMENT: Megaphone,
  MESSAGE_RECEIVED: MessageCircle,
  REPORT_READY: FileText,
}

/**
 * The unread number: read on every page change, when a page says a count changed (NAV_COUNTS_CHANGED), when the tab
 * comes back into view, and every minute while it is in view - never in a hidden tab. Only a hint: a failed call
 * keeps the last number.
 */
function useUnreadCount(pathname: string): [number, (n: number) => void, () => void] {
  const [count, setCount] = useState(0)
  const [changed, setChanged] = useState(0)
  const reload = useCallback(() => setChanged((n) => n + 1), [])

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') reload()
    }
    window.addEventListener(NAV_COUNTS_CHANGED, reload)
    document.addEventListener('visibilitychange', onVisible)
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') reload()
    }, POLL_MS)
    return () => {
      window.removeEventListener(NAV_COUNTS_CHANGED, reload)
      document.removeEventListener('visibilitychange', onVisible)
      window.clearInterval(timer)
    }
  }, [reload])

  useEffect(() => {
    let cancelled = false
    getUnreadNotificationCount()
      .then((n) => {
        if (!cancelled) setCount(n)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [pathname, changed])

  return [count, setCount, reload]
}

const ITEM =
  'flex cursor-default items-start gap-2.5 rounded-md px-2.5 py-2 outline-none select-none data-[highlighted]:bg-muted'

/**
 * The bell in the header: the unread number on it, and a list of the latest notifications under it. A click on one
 * marks it read and opens its page; "Marchează toate ca citite" clears the number.
 */
export function NotificationBell({ className }: { className?: string }) {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [count, setCount, reload] = useUnreadCount(pathname)
  const [items, setItems] = useState<AppNotification[] | null>(null)
  const [failed, setFailed] = useState(false)

  const load = () => {
    setFailed(false)
    listNotifications()
      .then(setItems)
      .catch(() => setFailed(true))
  }

  // a failed „read” goes back to how it was: the bell must not hide what the server still counts as unread
  const open = (n: AppNotification) => {
    if (!n.readAt) {
      const before = { count, items }
      setCount(Math.max(0, count - 1))
      setItems((list) => list?.map((x) => (x.id === n.id ? { ...x, readAt: new Date().toISOString() } : x)) ?? null)
      markNotificationRead(n.id).then(reload, () => {
        setCount(before.count)
        setItems(before.items)
      })
    }
    if (n.link) navigate(n.link)
  }

  const [readingAll, setReadingAll] = useState(false)
  const readAll = () => {
    if (readingAll) return
    setReadingAll(true)
    const before = { count, items }
    setCount(0)
    setItems((list) => list?.map((x) => (x.readAt ? x : { ...x, readAt: new Date().toISOString() })) ?? null)
    markAllNotificationsRead()
      .then(reload, () => {
        setCount(before.count)
        setItems(before.items)
      })
      .finally(() => setReadingAll(false))
  }

  const unread = items?.some((n) => !n.readAt) ?? false

  return (
    <Menu.Root onOpenChange={(isOpen) => isOpen && load()}>
      <Menu.Trigger
        data-testid="notification-bell"
        data-tour="bell"
        aria-label={count > 0 ? `Notificări, ${roCount(count, 'necitită', 'necitite')}` : 'Notificări'}
        title="Notificări"
        className={cn(
          'relative flex size-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 data-[popup-open]:bg-muted md:size-9',
          className,
        )}
      >
        <Bell aria-hidden="true" className="size-4" />
        {count > 0 && (
          <span
            aria-hidden="true"
            className="absolute top-1 right-1 min-w-4 rounded-full bg-destructive px-1 text-center text-[10px] leading-4 font-semibold text-white md:top-0 md:right-0"
          >
            {count > 99 ? '99+' : count}
          </span>
        )}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner side="bottom" align="end" sideOffset={6} collisionPadding={8} className="z-50">
          <Menu.Popup className="w-[min(22rem,calc(100vw-1rem))] rounded-lg bg-popover p-1 text-sm text-popover-foreground shadow-lg ring-1 ring-foreground/10 outline-none">
            <div className="flex items-center justify-between gap-2 px-2.5 pt-1.5 pb-1">
              <p className="font-semibold">Notificări</p>
            </div>
            <div className="max-h-[min(24rem,60vh)] overflow-y-auto">
              {items === null && !failed && <div className="px-2.5"><LoadingRows rows={3} label="Se încarcă…" /></div>}
              {failed && <p className="px-2.5 py-3 text-muted-foreground">Nu am putut încărca notificările.</p>}
              {items?.length === 0 && (
                <p className="px-2.5 py-6 text-center text-muted-foreground">Nu ai notificări.</p>
              )}
              {items?.map((n) => {
                const Icon = ICONS[n.type] ?? Bell
                return (
                  <Menu.Item key={n.id} className={ITEM} onClick={() => open(n)} data-unread={n.readAt ? undefined : 'true'}>
                    <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 flex-1">
                      <span className={cn('block leading-snug', !n.readAt && 'font-semibold')}>{n.title}</span>
                      {n.body && <span className="block text-xs leading-snug text-muted-foreground">{n.body}</span>}
                      <span className="block text-xs text-muted-foreground">{relativeTime(n.createdAt)}</span>
                    </span>
                    {!n.readAt && (
                      <>
                        <span aria-hidden="true" className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" />
                        <span className="sr-only">, necitită</span>
                      </>
                    )}
                  </Menu.Item>
                )
              })}
            </div>
            {unread && (
              <>
                <Menu.Separator className="my-1 h-px bg-border" />
                <Menu.Item className={cn(ITEM, 'items-center text-primary')} disabled={readingAll} onClick={readAll}>
                  <CheckCheck aria-hidden="true" className="size-4" />
                  Marchează toate ca citite
                </Menu.Item>
              </>
            )}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}
