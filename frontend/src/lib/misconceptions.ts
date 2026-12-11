// Greșeli tipice (V118): the sentences the screens say about a typical mistake. Pure, so they are tested alone.
import type { ClassMisconception, StudentMisconception } from '@/lib/api'
import { formatDay, roCount } from '@/lib/format'

/** "De 3 ori, în 2 teste · ultima dată pe 9 dec. 2026": how often, where and when a student made the mistake. */
export function misconceptionTally(m: Pick<StudentMisconception, 'times' | 'tests' | 'lastAt'>): string {
  const times = m.times === 1 ? 'O dată' : `De ${roCount(m.times, 'dată', 'ori')}`
  const where = m.tests > 1 ? `, în ${roCount(m.tests, 'test', 'teste')}` : ''
  return `${times}${where} · ultima dată pe ${formatDay(m.lastAt)}`
}

/**
 * What the student is told about how sure they were and since: a mistake made with „Știu sigur” is a belief to change,
 * not a slip. `you` false: the parent's and the teacher's wording ("a zis", not "ai zis").
 */
export function misconceptionNote(m: Pick<StudentMisconception, 'sure' | 'times' | 'rightSince'>, you = true): string | null {
  if (m.rightSince) return you ? 'Ai răspuns corect de atunci.' : 'A răspuns corect de atunci.'
  if (m.sure === 0) return null
  const verb = `${you ? 'ai' : 'a'} zis „Știu sigur”`
  const said = m.times === 1
    ? `${you ? 'Ai' : 'A'} zis „Știu sigur”`
    : m.sure === m.times
      ? `De fiecare dată ${verb}`
      : `${m.sure === 1 ? 'O dată' : `De ${roCount(m.sure, 'dată', 'ori')}`} ${verb}`
  return `${said}: merită lămurită, nu doar exersată.`
}

/** The students a catch-up homework on this mistake is for at first: those who have not answered it right since. */
export function catchUpStudentIds(m: ClassMisconception): number[] {
  return m.hits.filter((h) => !h.rightSince).map((h) => h.studentId)
}

/** "3 din 24 de elevi · 5 răspunsuri, 2 cu „Știu sigur” · 1 a răspuns corect de atunci". */
export function classMisconceptionLine(m: ClassMisconception, classSize: number): string {
  const parts = [`${m.students} din ${roCount(classSize, 'elev', 'elevi')}`]
  const answers = roCount(m.times, 'răspuns', 'răspunsuri')
  parts.push(m.sure > 0 ? `${answers}, ${m.sure} cu „Știu sigur”` : answers)
  const fixed = m.hits.filter((h) => h.rightSince).length
  if (fixed > 0) parts.push(`${fixed} ${fixed === 1 ? 'a' : 'au'} răspuns corect de atunci`)
  return parts.join(' · ')
}

/** The longest explanation offered as the name of a new catalogue mistake; a longer one is a teacher's sentence. */
export const SUGGESTED_NAME_MAX = 80

/**
 * The name offered for a new catalogue mistake made from an explanation: the explanation itself when it is short
 * enough to be a name ("A adunat numitorii."), else nothing - the teacher names it ("Unghiul înscris = arcul întreg").
 */
export function suggestedName(text: string | null): string {
  const flat = (text ?? '').trim().replace(/\s+/g, ' ')
  return flat.length <= SUGGESTED_NAME_MAX ? flat : ''
}
