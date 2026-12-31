import { AreaTabs } from '@/components/AreaTabs'

const TABS = {
  journal: { to: '/admin/journal', label: 'Jurnal' },
  usage: { to: '/admin/usage', label: 'Folosire' },
} as const

/** The admin's "Jurnal" area: who changed what, and what the app is used for. */
export function JournalTabs({ current }: { current: keyof typeof TABS }) {
  return <AreaTabs label="Jurnal" tabs={Object.values(TABS)} current={TABS[current].to} />
}
