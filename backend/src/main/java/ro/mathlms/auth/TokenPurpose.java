package ro.mathlms.auth;

/** What a signed one-time token is allowed to be used for. */
public enum TokenPurpose {
    VERIFY_EMAIL,
    PASSWORD_RESET,
    INVITE,
    ERASE_ACCOUNT,
    /** The emailed download link of a GDPR export archive. */
    GDPR_EXPORT,
    /** The "stop the weekly summary" link of its email: reusable, it only switches a setting off. */
    DIGEST_UNSUBSCRIBE
}
