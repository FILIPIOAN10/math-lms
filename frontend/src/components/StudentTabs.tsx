import { AreaTabs } from '@/components/AreaTabs'

const TEST_TABS = [
  { to: '/quizzes', label: 'Teste' },
  { to: '/simulare', label: 'Simulare EN', testId: 'my-simulations' },
] as const

const PROGRESS_TABS = [
  { to: '/progress', label: 'Rezultate' },
  { to: '/plan', label: 'Planul EN', testId: 'my-plan' },
] as const

/** The student's "Testele mele" area: the teacher's tests and the exam simulations they start themselves. */
export function StudentTestTabs({ current }: { current: (typeof TEST_TABS)[number]['to'] }) {
  return <AreaTabs label="Testele mele" tabs={TEST_TABS} current={current} />
}

/** The student's "Progresul meu" area: where they stand, and the plan up to the exam. */
export function StudentProgressTabs({ current }: { current: (typeof PROGRESS_TABS)[number]['to'] }) {
  return <AreaTabs label="Progresul meu" tabs={PROGRESS_TABS} current={current} />
}
