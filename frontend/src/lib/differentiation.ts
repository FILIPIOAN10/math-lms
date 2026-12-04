/** 7.2: how the teacher's pages name the levels of a differentiated homework (students never see them). */
export const LEVEL_NAMES: Record<number, string> = { 1: 'Nivel 1 (de bază)', 2: 'Nivel 2', 3: 'Nivel 3 (avansat)' }

/**
 * The overrides after moving a student. Kept even when it is the level the rule gives: the server marks a student
 * moved only when the level differs from the rule's.
 */
export function moveStudent(overrides: { studentId: number; level: number }[], studentId: number, level: number) {
  return [...overrides.filter((o) => o.studentId !== studentId), { studentId, level }]
}
