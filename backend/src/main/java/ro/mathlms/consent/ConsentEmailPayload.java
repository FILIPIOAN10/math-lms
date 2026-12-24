package ro.mathlms.consent;

import java.time.Instant;

/**
 * One email about a student's agreement in the outbox. Only the student's id and the moment it is about: the handler
 * reads where things stand and skips an email something newer has replaced (a corrected address, another answer).
 */
public record ConsentEmailPayload(Long studentId, Kind kind, Instant at) {

    public enum Kind {
        /** To the parent: the request, with the link that answers it. */
        REQUEST,
        /** To the parent who answered from the email: what was noted, and how to take it back. */
        CONFIRMATION,
        /** To the parent who agreed from the email: the student took that agreement back. */
        WITHDRAWN,
        /** To the student: the account is open. */
        OPENED
    }
}
