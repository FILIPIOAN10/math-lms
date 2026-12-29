package ro.mathlms.user;

/** Where a student's agreement stands (V127). Stored by name. Only {@link #GIVEN} opens the app. */
public enum ConsentState {
    /** Nobody asked yet, or a student who had agreed for themselves took it back: they are asked at their next page. */
    NOT_ASKED,
    /** Under 16: the request went to a parent, who has not answered. */
    WAITING,
    /** The answer was yes, but the app cannot tell who gave it: a teacher confirms it first (V129). */
    TO_CONFIRM,
    GIVEN,
    /** The parent said no, or took their agreement back. */
    REFUSED,
    /** The student took back the agreement a parent gave: a parent opens the account again, or the teacher does. */
    WITHDRAWN
}
