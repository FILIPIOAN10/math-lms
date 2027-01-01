package ro.mathlms.notification;

/** What a bell notification is about; the frontend picks its icon from it. Stored by name (VARCHAR 40). */
public enum NotificationType {
    /** A test was graded: the student and their linked parent. */
    RESULT_READY,
    /** New homework, visible now: the students it is for. */
    ASSIGNMENT_NEW,
    /** The homework's deadline is near and it is not handed in yet: that student. */
    ASSIGNMENT_DUE_SOON,
    /** A test paper waits for grading: the teacher who owns the test (the admins for a test nobody owns). */
    SUBMISSION_RECEIVED,
    /** A new account waits for approval: the admins. */
    ACCOUNT_PENDING,
    /** A "Test asemănător" was made for one student: that student. */
    FOLLOWUP_ASSIGNED,
    /** A badge was earned (V89): the student. */
    BADGE_EARNED,
    /** Monday's "Săptămâna ta" summary (V90): the student and their parent. */
    WEEKLY_DIGEST,
    /** A teacher's announcement to a class (V92): its students and, unless switched off, their parents. */
    ANNOUNCEMENT,
    /** A new message in a teacher/student/parent conversation. */
    MESSAGE_RECEIVED,
    /** 6.3: a student asked for an EN simulation the bank cannot fill: their teacher (the admins without one). */
    SIMULATION_BANK_SHORT,
    /** 7.4: the teacher sent the parents the report for the parents' meeting. */
    REPORT_READY,
    /**
     * The agreement for a student's account (V127): the linked parent is asked for it; the teacher hears it was refused
     * or taken back; the admins, that a parent wants the data deleted.
     */
    CONSENT,
    /** The daily reminder to review, at the time the student chose (V133): that student. */
    STUDY_REMINDER,
    /** The admin answered a „Spune-ne ce nu merge” message (V134): its author. */
    FEEDBACK_REPLY,
    /** Somebody wrote with „Spune-ne ce nu merge”: the admins. */
    FEEDBACK_NEW
}
