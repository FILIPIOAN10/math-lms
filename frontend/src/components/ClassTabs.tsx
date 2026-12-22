import { AreaTabs } from '@/components/AreaTabs'

export type ClassTab = 'students' | 'results' | 'books' | 'reports'

/** One class, one place: its people and homework, how they do on each chapter, its books, the reports for parents. */
export function ClassTabs({ classId, current }: { classId: number; current: ClassTab }) {
  const base = `/admin/classes/${classId}`
  const to: Record<ClassTab, string> = {
    students: base, results: `${base}/mastery`, books: `${base}/carti`, reports: `${base}/rapoarte`,
  }
  return (
    <AreaTabs
      label="Clasa"
      current={to[current]}
      tabs={[
        { to: to.students, label: 'Elevi', testId: 'class-students' },
        { to: to.results, label: 'Rezultate', testId: 'class-results' },
        { to: to.books, label: 'Cărți', testId: 'class-books' },
        { to: to.reports, label: 'Rapoarte', testId: 'class-reports' },
      ]}
    />
  )
}
