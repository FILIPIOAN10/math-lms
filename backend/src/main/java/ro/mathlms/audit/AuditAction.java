package ro.mathlms.audit;

import java.util.Arrays;
import java.util.List;

/**
 * What a journal row records. Stored by name ({@code VARCHAR(40)}), so renaming a constant orphans its old rows: add,
 * do not rename. The Romanian wording lives in the frontend.
 */
public enum AuditAction {
    CLASS_CREATED(AuditCategory.CONTENT),
    CLASS_UPDATED(AuditCategory.CONTENT),
    CLASS_DELETED(AuditCategory.CONTENT),
    /** V125: a class put in the archive at the end of its school year, or taken out of it. */
    CLASS_ARCHIVED(AuditCategory.CONTENT),
    CLASS_RESTORED(AuditCategory.CONTENT),
    BOOK_CREATED(AuditCategory.CONTENT),
    BOOK_UPDATED(AuditCategory.CONTENT),
    BOOK_DELETED(AuditCategory.CONTENT),
    CHAPTER_CREATED(AuditCategory.CONTENT),
    CHAPTER_UPDATED(AuditCategory.CONTENT),
    CHAPTER_DELETED(AuditCategory.CONTENT),
    EXERCISE_CREATED(AuditCategory.CONTENT),
    EXERCISE_UPDATED(AuditCategory.CONTENT),
    EXERCISE_DELETED(AuditCategory.CONTENT),
    /** EN chapter pages: the list, the theory photos and the worked examples on each page. */
    EN_CHAPTER_CREATED(AuditCategory.CONTENT),
    EN_CHAPTER_UPDATED(AuditCategory.CONTENT),
    EN_CHAPTER_DELETED(AuditCategory.CONTENT),
    EN_CHAPTER_PHOTO_ADDED(AuditCategory.CONTENT),
    EN_CHAPTER_PHOTO_REMOVED(AuditCategory.CONTENT),
    /** The written-out book pages of a chapter (V73) shown to students, or hidden again. */
    EN_CHAPTER_LESSON_SHOWN(AuditCategory.CONTENT),
    EN_CHAPTER_LESSON_HIDDEN(AuditCategory.CONTENT),
    /** A written-out page the transcription flagged ([?], a warning), read by the teacher (V77). */
    EN_CHAPTER_LESSON_PAGE_REVIEWED(AuditCategory.CONTENT),
    /** A drawing of a written-out page, compared with the book by the teacher (V126): students see it, or not. */
    EN_DRAWING_APPROVED(AuditCategory.CONTENT),
    EN_DRAWING_REJECTED(AuditCategory.CONTENT),
    /** A chapter's new lesson (V78): the teacher corrected its text, or approved it for students. */
    EN_LESSON_EDITED(AuditCategory.CONTENT),
    /** The teacher had the AI write, correct or finish a chapter's lesson (a paid run). */
    EN_LESSON_REQUESTED(AuditCategory.CONTENT),
    EN_LESSON_APPROVED(AuditCategory.CONTENT),
    EN_EXAMPLE_ADDED(AuditCategory.CONTENT),
    EN_EXAMPLE_UPDATED(AuditCategory.CONTENT),
    EN_EXAMPLE_DELETED(AuditCategory.CONTENT),
    EN_CHECKS_UPDATED(AuditCategory.CONTENT),
    GLOSSARY_CHANGED(AuditCategory.CONTENT),
    /** The automatic links: which EN chapter each place on the paper points at by default. */
    EN_CHAPTER_SLOTS_UPDATED(AuditCategory.CONTENT),
    /** The school's EN exam date (V84), which every student's study plan counts down to. */
    EN_EXAM_DATE_SET(AuditCategory.CONTENT),

    QUIZ_CREATED(AuditCategory.QUIZ),
    QUIZ_UPDATED(AuditCategory.QUIZ),
    QUIZ_COPIED(AuditCategory.QUIZ),
    /** 7.5: a test shared with the author's school, or taken back (the details say which). */
    QUIZ_SHARED(AuditCategory.QUIZ),
    QUIZ_PUBLISHED(AuditCategory.QUIZ),
    QUIZ_UNPUBLISHED(AuditCategory.QUIZ),
    QUIZ_DELETED(AuditCategory.QUIZ),
    QUESTION_ADDED(AuditCategory.QUIZ),
    QUESTION_UPDATED(AuditCategory.QUIZ),
    QUESTION_DELETED(AuditCategory.QUIZ),
    /** A deleted question brought back with "Anulează" (within 10 minutes). */
    QUESTION_RESTORED(AuditCategory.QUIZ),
    QUESTION_IMAGE_SET(AuditCategory.QUIZ),
    QUESTION_IMAGE_REMOVED(AuditCategory.QUIZ),
    /** A draft quiz made from photographed textbook pages (Faza 3); the quiz's own QUIZ_CREATED row comes with it. */
    QUIZ_FROM_PHOTOS(AuditCategory.QUIZ),
    /** A test made of „Teme recapitulative” exercises (V82); the quiz's own QUIZ_CREATED row comes with it. */
    QUIZ_FROM_RECAP(AuditCategory.QUIZ),
    /** „Test asemănător” (V85) for one student, from their graded paper; QUIZ_CREATED and the homework come with it. */
    QUIZ_FOLLOW_UP(AuditCategory.QUIZ),
    /** A catch-up homework aimed at one typical mistake (V118); QUIZ_CREATED and the homework come with it. */
    QUIZ_FROM_MISCONCEPTION(AuditCategory.QUIZ),
    /** 4.1: a test kept as a template („Salvează ca șablon”). */
    QUIZ_TEMPLATE_SAVED(AuditCategory.QUIZ),
    /** 7.3: a test printed for a class (variants, seed and QR token). */
    PAPER_PRINTED(AuditCategory.QUIZ),
    /** 7.3: the teacher scanned a student's paper sheet in for them. */
    PAPER_SCANNED(AuditCategory.QUIZ),
    RECAP_REVIEWED(AuditCategory.CONTENT),
    RECAP_EDITED(AuditCategory.CONTENT),
    RECAP_DELETED(AuditCategory.CONTENT),
    /** A question's right answer changed after the fact, every paper marked again. */
    ANSWER_KEY_CORRECTED(AuditCategory.QUIZ),

    ANSWER_GRADED(AuditCategory.GRADING),
    PAPER_COMMENTED(AuditCategory.GRADING),
    PAPER_GRADED(AuditCategory.GRADING),
    /** A final grade taken back to be corrected; finalising again writes a new PAPER_GRADED row. */
    PAPER_REOPENED(AuditCategory.GRADING),
    /** One more graded attempt at a test for one student ("+1 încercare"), the limit unchanged for the rest. */
    ATTEMPT_GRANTED(AuditCategory.GRADING),
    /** The class gradebook downloaded (Excel, PDF or CSV); the details say which file and which days. */
    GRADEBOOK_EXPORTED(AuditCategory.GRADING),
    /** 7.4: the progress reports of a class sent to the parents (frozen as sent). */
    REPORTS_SHARED(AuditCategory.GRADING),

    HOMEWORK_ASSIGNED(AuditCategory.HOMEWORK),
    /** 7.2: a differentiated homework: one test per student, at their level on some EN chapters. */
    HOMEWORK_DIFFERENTIATED(AuditCategory.HOMEWORK),
    HOMEWORK_RESCHEDULED(AuditCategory.HOMEWORK),
    HOMEWORK_DELETED(AuditCategory.HOMEWORK),
    /** One student given their own deadline or excused from a homework (or the exception changed). */
    HOMEWORK_OVERRIDE_SET(AuditCategory.HOMEWORK),
    /** One student back on the class deadline. */
    HOMEWORK_OVERRIDE_REMOVED(AuditCategory.HOMEWORK),
    /** "Trimite reminder": the students who had not handed in were emailed now (how many, never who). */
    HOMEWORK_REMINDER_SENT(AuditCategory.HOMEWORK),
    /** A chapter put first into one student's study plan (V84), or taken out again. */
    STUDY_PLAN_PINNED(AuditCategory.HOMEWORK),
    STUDY_PLAN_UNPINNED(AuditCategory.HOMEWORK),
    /** A class announcement (V92) posted, changed or deleted; the label is the class, never the text. */
    ANNOUNCEMENT_POSTED(AuditCategory.HOMEWORK),
    ANNOUNCEMENT_UPDATED(AuditCategory.HOMEWORK),
    ANNOUNCEMENT_DELETED(AuditCategory.HOMEWORK),

    ACCOUNT_APPROVED(AuditCategory.PEOPLE),
    ACCOUNT_REJECTED(AuditCategory.PEOPLE),
    PARENT_LINKED(AuditCategory.PEOPLE),
    /** A student's extra time on timed tests set or taken away (CES). */
    EXTRA_TIME_CHANGED(AuditCategory.PEOPLE),
    /** 7.5: a co-teacher added to a class (with their right: FULL or GRADE), or taken off it. */
    CLASS_TEACHER_ADDED(AuditCategory.PEOPLE),
    CLASS_TEACHER_REMOVED(AuditCategory.PEOPLE),
    /** 7.5: a school created by the platform admin; an account put in a school (as teacher or principal). */
    SCHOOL_CREATED(AuditCategory.PEOPLE),
    SCHOOL_MEMBER_SET(AuditCategory.PEOPLE),
    STUDENT_ENROLLED(AuditCategory.PEOPLE),
    STUDENT_UNENROLLED(AuditCategory.PEOPLE),
    INVITE_LINK_CREATED(AuditCategory.PEOPLE),
    INVITE_LINK_REVOKED(AuditCategory.PEOPLE),
    /** A newcomer joined a class (or became a student's parent) through an invite link: no teacher step, so it is logged. */
    JOINED_BY_INVITE(AuditCategory.PEOPLE),
    /** An admin removed a student's account: anonymised like a GDPR erasure, the grades kept without a name. */
    STUDENT_REMOVED(AuditCategory.PEOPLE),
    /** The agreement for a student's account (V127): asked of a parent, given, refused by a parent (or taken back). */
    CONSENT_REQUESTED(AuditCategory.PEOPLE),
    CONSENT_GIVEN(AuditCategory.PEOPLE),
    CONSENT_REFUSED(AuditCategory.PEOPLE),
    /** A teacher confirmed who had given it: a parent, or a student who is 16. */
    CONSENT_CONFIRMED(AuditCategory.PEOPLE),
    /** The student took it back, or the teacher has them asked from the start. */
    CONSENT_WITHDRAWN(AuditCategory.PEOPLE),
    /** The separate agreement for the AI functions, changed by the student. */
    CONSENT_AI_CHANGED(AuditCategory.PEOPLE),

    LOGIN_FAILED(AuditCategory.SECURITY),
    LOGIN_CHALLENGE_STARTED(AuditCategory.SECURITY),
    LOGIN_SUCCEEDED(AuditCategory.SECURITY),
    TWO_FACTOR_FAILED(AuditCategory.SECURITY),
    TWO_FACTOR_SUCCEEDED(AuditCategory.SECURITY),
    TWO_FACTOR_ENABLED(AuditCategory.SECURITY),
    TWO_FACTOR_DISABLED(AuditCategory.SECURITY),
    TWO_FACTOR_RECOVERY_CODES_REGENERATED(AuditCategory.SECURITY),
    PASSWORD_RESET(AuditCategory.SECURITY),
    GDPR_EXPORT_REQUESTED(AuditCategory.SECURITY),
    TEACHER_SCOPE_DENIED(AuditCategory.SECURITY);

    private final AuditCategory category;

    AuditAction(AuditCategory category) {
        this.category = category;
    }

    public AuditCategory category() {
        return category;
    }

    public static List<AuditAction> in(AuditCategory category) {
        return Arrays.stream(values()).filter(a -> a.category == category).toList();
    }
}
