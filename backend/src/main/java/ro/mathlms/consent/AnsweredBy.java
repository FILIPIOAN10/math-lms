package ro.mathlms.consent;

/** Who answered for a student's account, and how. Stored by name. */
public enum AnsweredBy {
    /** The student, who says they are 16 or older. */
    STUDENT,
    /** A parent, through the link sent to their email; no account needed. */
    PARENT_EMAIL,
    /** The parent linked to the student, from their own account. */
    PARENT_ACCOUNT,
    /** A parent, outside the app (the signed form): the teacher wrote it down. */
    PAPER
}
