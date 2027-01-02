import { useState } from 'react'
import { AlarmClock, Award, Bell, BookOpen, CalendarClock, CalendarRange, CheckCheck, FileCheck2, FileQuestion, FileText, Inbox, Megaphone, MessageCircle, MessageSquareReply, MessageSquareWarning, ShieldCheck, Sparkles, UserPlus, type LucideIcon } from 'lucide-react'
import { Menu } from '@base-ui/react/menu'
import { useLocation, useNavigate } from 'react-router-dom'
import { markAllNotificationsRead, markNotificationRead, type AppNotification, type NotificationType } from '@/lib/api'
import { relativeTime, roCount } from '@/lib/format'
import { useCountsFollowPages, useNotifications, useUnreadNotificationCount } from '@/lib/queries'
import { useAppQueryClient } from '@/lib/queryClient'
import { queryKeys } from '@/lib/queryKeys'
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
  SIMULATION_BANK_SHORT: FileQuestion,
  REPORT_READY: FileText,
  CONSENT: ShieldCheck,
  STUDY_REMINDER: AlarmClock,
  FEEDBACK_REPLY: MessageSquareReply,
  FEEDBACK_NEW: MessageSquareWarning,
}

const UNREAD_KEYS = [queryKeys.notifications.unread()] as const

/**
 * The unread number, from the shared cache: asked for every minute while the tab is in view (never in a hidden tab),
 * when the tab comes back into view or the page changes once it is older than 30 s, and at once when a page says a
 * count changed (NAV_COUNTS_CHANGED). Only a hint: a failed call keeps the last number. `setCount` shows a number
 * before the server says it (a notification just read); `reload` asks the server again.
 */
function useUnreadCount(pathname: string): [number, (n: number) => void, () => void] {
  const client = useAppQueryClient()
  const count = useUnreadNotificationCount(POLL_MS).data ?? 0
  useCountsFollowPages(pathname, UNREAD_KEYS)
  const setCount = (n: number) => {
    // an answer already on its way must not bring back the number just changed here
    void client.cancelQueries({ queryKey: queryKeys.notifications.unread() })
    client.setQueryData(queryKeys.notifications.unread(), n)
  }
  const reload = () => void client.invalidateQueries({ queryKey: queryKeys.notifications.unread() })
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
  const client = useAppQueryClient()
  const [count, setCount, reload] = useUnreadCount(pathname)
  // read each time the bell opens; the last list shows meanwhile
  const [menuOpen, setMenuOpen] = useState(false)
  const list = useNotifications(menuOpen)
  const items = list.data ?? null
  const failed = list.isError && !list.isFetching
  const setItems = (change: (list: AppNotification[] | undefined) => AppNotification[] | undefined) =>
    client.setQueryData(queryKeys.notifications.list(), change)

  // a failed „read” goes back to how it was: the bell must not hide what the server still counts as unread
  const open = (n: AppNotification) => {
    if (!n.readAt) {
      const before = { count, items }
      setCount(Math.max(0, count - 1))
      setItems((list) => list?.map((x) => (x.id === n.id ? { ...x, readAt: new Date().toISOString() } : x)))
      markNotificationRead(n.id).then(reload, () => {
        setCount(before.count)
        setItems(() => before.items ?? undefined)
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
    setItems((list) => list?.map((x) => (x.readAt ? x : { ...x, readAt: new Date().toISOString() })))
    markAllNotificationsRead()
      .then(reload, () => {
        setCount(before.count)
        setItems(() => before.items ?? undefined)
      })
      .finally(() => setReadingAll(false))
  }

  const unread = items?.some((n) => !n.readAt) ?? false

  return (
    <Menu.Root onOpenChange={setMenuOpen}>
      <Menu.Trigger
        data-testid="notification-bell"
        data-tour="bell"
        aria-label={count > 0 ? `Notificări, ${roCount(count, 'necitită', 'necitite')}` : 'Notificări'}
        title="Notificări"
        className={cn(
          'relative flex size-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 data-[popup-open]:bg-muted md:size-9 touch:size-11',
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
