import { describe, expect, it } from 'vitest'
import { type AuditAction, type AuditEntry } from '@/lib/api'
import { AUDIT_ACTION_LABELS, auditActor, auditSubject, linksToStudent } from '@/lib/audit'

const entry = (action: AuditAction, label: string, studentId: number | null = 4): AuditEntry => ({
  id: 1, occurredAt: '2026-10-11T08:30:00Z', action, category: 'PEOPLE', actorName: 'Prof', entityId: null, label,
  details: null, studentId, studentName: studentId ? 'Ana' : null, relatedName: null,
})

describe('audit', () => {
  it('has a Romanian label for every action the server writes', () => {
    // The backend's AuditAction enum, in its order: a new constant there needs a label here.
    const server: AuditAction[] = [
      'CLASS_CREATED', 'CLASS_UPDATED', 'CLASS_DELETED', 'CLASS_ARCHIVED', 'CLASS_RESTORED', 'BOOK_CREATED', 'BOOK_UPDATED', 'BOOK_DELETED',
      'CHAPTER_CREATED', 'CHAPTER_UPDATED', 'CHAPTER_DELETED', 'EXERCISE_CREATED', 'EXERCISE_UPDATED',
      'EXERCISE_DELETED', 'EN_CHAPTER_CREATED', 'EN_CHAPTER_UPDATED', 'EN_CHAPTER_DELETED', 'EN_CHAPTER_PHOTO_ADDED',
      'EN_CHAPTER_PHOTO_REMOVED', 'EN_CHAPTER_LESSON_SHOWN', 'EN_CHAPTER_LESSON_HIDDEN', 'EN_CHAPTER_LESSON_PAGE_REVIEWED', 'EN_DRAWING_APPROVED', 'EN_DRAWING_REJECTED', 'EN_LESSON_REQUESTED', 'EN_LESSON_EDITED', 'EN_LESSON_APPROVED', 'EN_EXAMPLE_ADDED', 'EN_EXAMPLE_UPDATED', 'EN_EXAMPLE_DELETED', 'EN_CHECKS_UPDATED', 'GLOSSARY_CHANGED', 'EN_CHAPTER_SLOTS_UPDATED', 'EN_EXAM_DATE_SET', 'QUIZ_CREATED', 'QUIZ_UPDATED', 'QUIZ_COPIED', 'QUIZ_SHARED', 'QUIZ_PUBLISHED', 'QUIZ_UNPUBLISHED',
      'QUIZ_DELETED', 'QUESTION_ADDED', 'QUESTION_UPDATED', 'QUESTION_DELETED', 'QUESTION_RESTORED', 'QUESTION_IMAGE_SET',
      'QUESTION_IMAGE_REMOVED', 'QUIZ_FROM_PHOTOS', 'QUIZ_FROM_RECAP', 'QUIZ_FOLLOW_UP', 'QUIZ_FROM_MISCONCEPTION', 'QUIZ_TEMPLATE_SAVED', 'PAPER_PRINTED', 'PAPER_SCANNED', 'RECAP_REVIEWED', 'RECAP_EDITED', 'RECAP_DELETED', 'ANSWER_GRADED', 'PAPER_COMMENTED', 'PAPER_GRADED', 'PAPER_REOPENED', 'ATTEMPT_GRANTED', 'GRADEBOOK_EXPORTED', 'REPORTS_SHARED', 'ANSWER_KEY_CORRECTED', 'HOMEWORK_ASSIGNED', 'HOMEWORK_DIFFERENTIATED',
      'HOMEWORK_RESCHEDULED', 'HOMEWORK_DELETED', 'HOMEWORK_OVERRIDE_SET', 'HOMEWORK_OVERRIDE_REMOVED', 'HOMEWORK_REMINDER_SENT', 'STUDY_PLAN_PINNED', 'STUDY_PLAN_UNPINNED', 'ANNOUNCEMENT_POSTED', 'ANNOUNCEMENT_UPDATED', 'ANNOUNCEMENT_DELETED', 'ACCOUNT_APPROVED', 'ACCOUNT_REJECTED', 'PARENT_LINKED', 'EXTRA_TIME_CHANGED', 'CLASS_TEACHER_ADDED', 'CLASS_TEACHER_REMOVED', 'SCHOOL_CREATED', 'SCHOOL_MEMBER_SET',
      'STUDENT_ENROLLED', 'STUDENT_UNENROLLED', 'INVITE_LINK_CREATED', 'INVITE_LINK_REVOKED', 'JOINED_BY_INVITE', 'STUDENT_REMOVED',
      'CONSENT_REQUESTED', 'CONSENT_GIVEN', 'CONSENT_REFUSED', 'CONSENT_CONFIRMED', 'CONSENT_WITHDRAWN', 'CONSENT_AI_CHANGED',
      'LOGIN_FAILED', 'LOGIN_CHALLENGE_STARTED', 'LOGIN_SUCCEEDED', 'TWO_FACTOR_FAILED', 'TWO_FACTOR_SUCCEEDED',
      'TWO_FACTOR_ENABLED', 'TWO_FACTOR_DISABLED', 'TWO_FACTOR_RECOVERY_CODES_REGENERATED', 'PASSWORD_RESET',
      'GDPR_EXPORT_REQUESTED', 'TEACHER_SCOPE_DENIED',
    ]
    expect(Object.keys(AUDIT_ACTION_LABELS).sort()).toEqual([...server].sort())
  })

  it('does not repeat a subject that only says the action again', () => {
    expect(auditSubject(entry('ACCOUNT_APPROVED', 'Cont aprobat'))).toBeNull()
    expect(auditSubject(entry('STUDENT_ENROLLED', 'Clasa a 8-a'))).toBe('Clasa a 8-a')
  })

  it('says a parent answered from the email, where no account did', () => {
    expect(auditActor({ ...entry('CONSENT_GIVEN', 'Acordul pentru cont'), actorName: null })).toBe('un părinte, din email')
    expect(auditActor({ ...entry('CONSENT_GIVEN', 'Acordul pentru cont'), actorName: 'Maria Pop' })).toBe('Maria Pop')
    expect(auditActor({ ...entry('CONSENT_WITHDRAWN', 'Acordul pentru cont'), actorName: null })).toBe('cont șters')
  })

  it("links the person to a student page except for account decisions (a parent's or a teacher's account)", () => {
    expect(linksToStudent(entry('STUDENT_ENROLLED', 'Clasa a 8-a'))).toBe(true)
    expect(linksToStudent(entry('ACCOUNT_APPROVED', 'Cont aprobat'))).toBe(false)
    expect(linksToStudent(entry('CLASS_CREATED', 'Clasa a 8-a', null))).toBe(false)
  })
})
