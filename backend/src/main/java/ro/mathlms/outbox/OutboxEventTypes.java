package ro.mathlms.outbox;

/** Outbox event-type strings. Constants so the publisher and its handler cannot drift apart on a typo. */
public final class OutboxEventTypes {

    /** "The result of your / your child's test is ready" email — one event per recipient. */
    public static final String RESULT_READY_EMAIL = "RESULT_READY_EMAIL";
    public static final String ASSIGNMENT_REMINDER_EMAIL = "ASSIGNMENT_REMINDER_EMAIL";
    /** "Someone used an admin invite link and waits for your approval" email — one event per active admin. */
    public static final String ADMIN_INVITE_USED = "ADMIN_INVITE_USED";
    /** "Your account was approved" email, to the newcomer an admin let in. */
    public static final String ACCOUNT_APPROVED_EMAIL = "ACCOUNT_APPROVED_EMAIL";
    /** Build one GDPR export archive and email its download link. */
    public static final String GDPR_EXPORT_BUILD = "GDPR_EXPORT_BUILD";
    /** Monday's "Săptămâna ta" email - one event per recipient (the student, the parent). */
    public static final String WEEKLY_DIGEST_EMAIL = "WEEKLY_DIGEST_EMAIL";
    /** Monday's summary of a teacher's classes. */
    public static final String TEACHER_DIGEST_EMAIL = "TEACHER_DIGEST_EMAIL";
    /** 4.4: one class announcement to one reader, when the teacher asked for emails. */
    public static final String ANNOUNCEMENT_EMAIL = "ANNOUNCEMENT_EMAIL";
    /** The request for a parent's agreement (V127), its confirmation, or "your account is open" to the student. */
    public static final String CONSENT_EMAIL = "CONSENT_EMAIL";
    /** A browser push corresponding to one persisted in-app notification. */
    public static final String PUSH_NOTIFICATION = "PUSH_NOTIFICATION";

    private OutboxEventTypes() {
    }
}
