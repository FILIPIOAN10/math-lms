package ro.mathlms.user;

/** Where a student's agreement stands (V127). Stored by name. Only {@link #GIVEN} opens the app. */
public enum ConsentState {
    /** Nobody asked yet, or the answer was taken back by the student: they are asked at their next page. */
    NOT_ASKED,
    /** Under 16: the request went to a parent, who has not answered. */
    WAITING,
    GIVEN,
    /** The parent said no, or took their agreement back. */
    REFUSED
}
