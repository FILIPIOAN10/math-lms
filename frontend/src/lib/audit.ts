import { type AuditAction, type AuditCategory, type AuditEntry } from '@/lib/api'

/** The filter groups, in the order the select lists them. */
export const AUDIT_CATEGORIES: { value: AuditCategory; label: string }[] = [
  { value: 'GRADING', label: 'Corectură' },
  { value: 'QUIZ', label: 'Teste' },
  { value: 'HOMEWORK', label: 'Teme' },
  { value: 'CONTENT', label: 'Conținut' },
  { value: 'PEOPLE', label: 'Elevi și părinți' },
  { value: 'SECURITY', label: 'Securitate' },
]

/** What happened, as the teacher would say it. */
export const AUDIT_ACTION_LABELS: Record<AuditAction, string> = {
  CLASS_CREATED: 'Clasă creată',
  CLASS_UPDATED: 'Clasă modificată',
  CLASS_DELETED: 'Clasă ștearsă',
  CLASS_ARCHIVED: 'Clasă arhivată',
  CLASS_RESTORED: 'Clasă scoasă din arhivă',
  BOOK_CREATED: 'Carte adăugată',
  BOOK_UPDATED: 'Carte modificată',
  BOOK_DELETED: 'Carte ștearsă',
  CHAPTER_CREATED: 'Capitol adăugat',
  CHAPTER_UPDATED: 'Capitol modificat',
  CHAPTER_DELETED: 'Capitol șters',
  EXERCISE_CREATED: 'Exercițiu adăugat',
  EXERCISE_UPDATED: 'Exercițiu modificat',
  EXERCISE_DELETED: 'Exercițiu șters',
  EN_CHAPTER_CREATED: 'Capitol EN adăugat',
  EN_CHAPTER_UPDATED: 'Capitol EN modificat',
  EN_CHAPTER_DELETED: 'Capitol EN șters',
  EN_CHAPTER_PHOTO_ADDED: 'Poză cu materia adăugată',
  EN_CHAPTER_PHOTO_REMOVED: 'Poză cu materia ștearsă',
  EN_CHAPTER_LESSON_SHOWN: 'Lecția completă arătată elevilor',
  EN_CHAPTER_LESSON_HIDDEN: 'Lecția completă ascunsă elevilor',
  EN_CHAPTER_LESSON_PAGE_REVIEWED: 'Pagină din lecție verificată',
  EN_DRAWING_APPROVED: 'Desen din lecție aprobat',
  EN_DRAWING_REJECTED: 'Desen din lecție respins',
  EN_LESSON_REQUESTED: 'Lecție cerută de la AI',
  EN_LESSON_EDITED: 'Lecție nouă corectată',
  EN_LESSON_APPROVED: 'Lecție nouă aprobată',
  EN_EXAMPLE_ADDED: 'Model rezolvat adăugat',
  EN_EXAMPLE_UPDATED: 'Model rezolvat modificat',
  EN_EXAMPLE_DELETED: 'Model rezolvat șters',
  EN_CHECKS_UPDATED: 'Întrebări de verificare schimbate',
  GLOSSARY_CHANGED: 'Termen din dicționar',
  EN_CHAPTER_SLOTS_UPDATED: 'Legături automate EN modificate',
  EN_EXAM_DATE_SET: 'Data EN stabilită',
  QUIZ_CREATED: 'Test creat',
  QUIZ_UPDATED: 'Test modificat',
  QUIZ_COPIED: 'Test copiat',
  QUIZ_SHARED: 'Test partajat cu școala',
  QUIZ_PUBLISHED: 'Test publicat',
  QUIZ_UNPUBLISHED: 'Test depublicat',
  QUIZ_DELETED: 'Test șters',
  QUESTION_ADDED: 'Întrebare adăugată',
  QUESTION_UPDATED: 'Întrebare modificată',
  QUESTION_DELETED: 'Întrebare ștearsă',
  QUESTION_RESTORED: 'Întrebare adusă înapoi',
  QUESTION_IMAGE_SET: 'Imagine pusă la întrebare',
  QUESTION_IMAGE_REMOVED: 'Imagine scoasă de la întrebare',
  QUIZ_FROM_PHOTOS: 'Test generat din poze',
  QUIZ_FROM_RECAP: 'Test din culegere',
  QUIZ_FOLLOW_UP: 'Test asemănător pentru un elev',
  QUIZ_FROM_MISCONCEPTION: 'Temă pe o greșeală tipică',
  QUIZ_TEMPLATE_SAVED: 'Test salvat ca șablon',
  PAPER_PRINTED: 'Test tipărit pentru hârtie',
  PAPER_SCANNED: 'Lucrare pe hârtie scanată de profesor',
  RECAP_REVIEWED: 'Exercițiu din culegere verificat',
  RECAP_EDITED: 'Exercițiu aprobat din culegere corectat',
  RECAP_DELETED: 'Exercițiu șters din culegere',
  ANSWER_GRADED: 'Punctaj dat',
  PAPER_COMMENTED: 'Comentariu pe lucrare',
  PAPER_GRADED: 'Lucrare notată',
  PAPER_REOPENED: 'Lucrare redeschisă',
  ATTEMPT_GRANTED: 'O încercare în plus pentru un elev',
  GRADEBOOK_EXPORTED: 'Catalog descărcat',
  REPORTS_SHARED: 'Rapoarte trimise părinților',
  ANSWER_KEY_CORRECTED: 'Răspuns corect schimbat',
  HOMEWORK_ASSIGNED: 'Temă dată',
  HOMEWORK_DIFFERENTIATED: 'Temă diferențiată pe niveluri',
  HOMEWORK_RESCHEDULED: 'Termen mutat',
  HOMEWORK_DELETED: 'Temă ștearsă',
  HOMEWORK_OVERRIDE_SET: 'Excepție la temă pentru un elev',
  HOMEWORK_OVERRIDE_REMOVED: 'Elev înapoi la termenul clasei',
  HOMEWORK_REMINDER_SENT: 'Reminder trimis elevilor',
  STUDY_PLAN_PINNED: 'Capitol pus în planul elevului',
  STUDY_PLAN_UNPINNED: 'Capitol scos din planul elevului',
  ANNOUNCEMENT_POSTED: 'Anunț trimis clasei',
  ANNOUNCEMENT_UPDATED: 'Anunț modificat',
  ANNOUNCEMENT_DELETED: 'Anunț șters',
  ACCOUNT_APPROVED: 'Cont aprobat',
  ACCOUNT_REJECTED: 'Cont respins',
  PARENT_LINKED: 'Părinte legat',
  EXTRA_TIME_CHANGED: 'Timp suplimentar schimbat',
  CLASS_TEACHER_ADDED: 'Coprofesor adăugat la clasă',
  CLASS_TEACHER_REMOVED: 'Coprofesor scos de la clasă',
  SCHOOL_CREATED: 'Școală creată',
  SCHOOL_MEMBER_SET: 'Cont pus într-o școală',
  STUDENT_ENROLLED: 'Înscris în clasă',
  STUDENT_UNENROLLED: 'Scos din clasă',
  INVITE_LINK_CREATED: 'Link de invitație creat',
  INVITE_LINK_REVOKED: 'Link de invitație oprit',
  JOINED_BY_INVITE: 'Intrat prin link',
  STUDENT_REMOVED: 'Elev șters',
  CONSENT_REQUESTED: 'Acord cerut unui părinte',
  CONSENT_GIVEN: 'Acord dat pentru cont',
  CONSENT_REFUSED: 'Acord refuzat sau retras de părinte',
  CONSENT_CONFIRMED: 'Acord confirmat de profesor',
  CONSENT_WITHDRAWN: 'Acord retras',
  CONSENT_AI_CHANGED: 'Acord pentru AI schimbat',
  LOGIN_FAILED: 'Conectare respinsă',
  LOGIN_CHALLENGE_STARTED: 'Verificare 2FA începută',
  LOGIN_SUCCEEDED: 'Conectare reușită',
  TWO_FACTOR_FAILED: 'Verificare 2FA respinsă',
  TWO_FACTOR_SUCCEEDED: 'Verificare 2FA reușită',
  TWO_FACTOR_ENABLED: 'Autentificare în doi pași activată',
  TWO_FACTOR_DISABLED: 'Autentificare în doi pași dezactivată',
  TWO_FACTOR_RECOVERY_CODES_REGENERATED: 'Coduri de recuperare regenerate',
  PASSWORD_RESET: 'Parolă resetată',
  GDPR_EXPORT_REQUESTED: 'Export de date cerut',
  TEACHER_SCOPE_DENIED: 'Acces la resursa altui profesor respins',
}

export function auditActionLabel(action: AuditAction): string {
  return AUDIT_ACTION_LABELS[action] ?? action
}

/** The row's subject, unless it only repeats the action ("Cont aprobat" / "Cont aprobat"). */
export function auditSubject(entry: AuditEntry): string | null {
  if (entry.category === 'SECURITY') return null
  return entry.label === auditActionLabel(entry.action) ? null : entry.label
}

/** Rows whose person is the student whose page exists (an approved account may be a parent's or a teacher's). */
export function linksToStudent(entry: AuditEntry): boolean {
  // A removed student has no page any more.
  return entry.studentId !== null && entry.action !== 'ACCOUNT_APPROVED' && entry.action !== 'ACCOUNT_REJECTED'
    && entry.action !== 'STUDENT_REMOVED'
}

/** A parent's answer from the emailed link has no account behind it. */
const FROM_AN_EMAIL: AuditAction[] = ['CONSENT_GIVEN', 'CONSENT_REFUSED']

/** Who did it: a name, or what is left when the account is gone. */
export function auditActor(entry: AuditEntry): string {
  if (entry.actorName === null && FROM_AN_EMAIL.includes(entry.action)) return 'un părinte, din email'
  return entry.actorName ?? (entry.category === 'SECURITY' ? 'cont necunoscut' : 'cont șters')
}
