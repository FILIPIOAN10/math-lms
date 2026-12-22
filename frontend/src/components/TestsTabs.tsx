import { AreaTabs } from '@/components/AreaTabs'

const TABS = {
  quizzes: { to: '/admin/quizzes', label: 'Teste' },
  assignments: { to: '/admin/assignments', label: 'Teme', testId: 'admin-assignments' },
  culegere: { to: '/admin/culegere', label: 'Culegere' },
} as const

/** The teacher's "Teste" area (T6): the quizzes, the homework made from them, and the exercise collection they come from. */
export function TestsTabs({ current }: { current: keyof typeof TABS }) {
  return <AreaTabs label="Teste" tabs={Object.values(TABS)} current={TABS[current].to} />
}
