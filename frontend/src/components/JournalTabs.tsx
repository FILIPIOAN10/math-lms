import { AreaTabs } from '@/components/AreaTabs'
import { useFeedback } from '@/lib/queries'

const TABS = {
  journal: { to: '/admin/journal', label: 'Jurnal' },
  usage: { to: '/admin/usage', label: 'Folosire' },
  feedback: { to: '/admin/feedback', label: 'Ce nu merge' },
} as const

/** The admin's "Jurnal" area: who changed what, what the app is used for, and what people say does not work. */
export function JournalTabs({ current }: { current: keyof typeof TABS }) {
  const unsolved = useFeedback('NEW').data?.length
  const tabs = [TABS.journal, TABS.usage, { ...TABS.feedback, label: TABS.feedback.label + (unsolved ? ` (${unsolved})` : '') }]
  return <AreaTabs label="Jurnal" tabs={tabs} current={TABS[current].to} />
}
