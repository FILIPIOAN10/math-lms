import { AreaTabs } from '@/components/AreaTabs'

const TABS = {
  journal: { to: '/admin/journal', label: 'Jurnal' },
  usage: { to: '/admin/usage', label: 'Folosire' },
  feedback: { to: '/admin/feedback', label: 'Ce nu merge' },
} as const

/** The admin's "Jurnal" area: who changed what, what the app is used for, and what people say does not work. */
export function JournalTabs({ current }: { current: keyof typeof TABS }) {
  return <AreaTabs label="Jurnal" tabs={Object.values(TABS)} current={TABS[current].to} />
}
