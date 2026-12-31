package ro.mathlms.user;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

import java.time.Instant;
import java.time.LocalTime;
import java.util.Objects;

@Entity
@Table(name = "users")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class User {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true)
    private String email;

    @Column(name = "full_name", nullable = false)
    private String fullName;

    /** BCrypt hash; null for Google-only accounts. */
    @Column
    private String password;

    /** Google subject id; null until the account is linked to Google. */
    @Column(name = "google_id")
    private String googleId;

    /** true once the email is confirmed (immediately true for Google logins). */
    @Column(name = "email_verified", nullable = false)
    private boolean emailVerified = false;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 30)
    private AccountStatus status = AccountStatus.PENDING_VERIFICATION;

    /** Bumped whenever all access and refresh sessions must become invalid immediately. */
    @Column(name = "token_version", nullable = false)
    private int tokenVersion = 0;

    /** Real role, assigned only when an admin approves the account. */
    @Enumerated(EnumType.STRING)
    @Column(length = 20)
    private Role role;

    /** Role asked for via the invite link; the real role lives in {@link #role}. */
    @Enumerated(EnumType.STRING)
    @Column(name = "requested_role", length = 20)
    private Role requestedRole;

    /** The PARENT account this student belongs to; null until an admin links them. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "parent_id")
    private User parent;

    /** GDPR Art. 17 tombstone: once true the account is anonymised and can never authenticate. */
    @Column(nullable = false)
    private boolean erased = false;

    @Column(name = "erased_at")
    private Instant erasedAt;

    /** F8: the authenticator-app secret, encrypted (TotpSecretCipher); null = two-step sign-in is off. */
    @Column(name = "totp_secret")
    private String totpSecret;

    @Column(name = "totp_enabled_at")
    private Instant totpEnabledAt;

    /** The 30-second step of the last code accepted: that code (and older ones) can never be used again. */
    @Column(name = "totp_last_step")
    private Long totpLastStep;

    /**
     * The stored class/parent invite link this account registered through (T1), or null. When the account becomes
     * active it is enrolled / linked from there, with no admin step.
     */
    @Column(name = "invite_link_id")
    private Long inviteLinkId;

    /** Extra time on timed tests, a share of each test's limit (see {@link ExtraTime}); 0 = none. Only a student has it. */
    @Column(name = "extra_time_percent", nullable = false)
    private int extraTimePercent = 0;

    /** V88: the guided tour was finished or skipped; null = show it once. */
    @Column(name = "tour_completed_at")
    private Instant tourCompletedAt;

    /** V88: "Primii pași" on Acasă was put away. */
    @Column(name = "checklist_hidden_at")
    private Instant checklistHiddenAt;

    /** V88: the Monday summary email; the in-app summary does not depend on it. */
    @Column(name = "weekly_digest_enabled", nullable = false)
    private boolean weeklyDigestEnabled = true;

    /** V97: push quiet hours in Europe/Bucharest. */
    @Column(name = "quiet_from", nullable = false)
    private LocalTime quietFrom = LocalTime.of(22, 0);

    @Column(name = "quiet_to", nullable = false)
    private LocalTime quietTo = LocalTime.of(7, 0);

    /** V133: when a student wants to be reminded to review (Europe/Bucharest); null = never. */
    @Column(name = "study_reminder_at")
    private LocalTime studyReminderAt;

    /** V98: teachers may stop parent-initiated conversations. */
    @Column(name = "messages_from_parents", nullable = false)
    private boolean messagesFromParents = true;

    /** V98: parents may write only on workdays 08:00–18:00 in Bucharest. */
    @Column(name = "parents_office_hours_only", nullable = false)
    private boolean parentsOfficeHoursOnly;

    @Column(name = "office_hours_note", length = 120)
    private String officeHoursNote;

    /** V99: SHA-256 of the revocable private calendar feed token; the bearer token itself is never stored. */
    @Column(name = "calendar_token_hash", length = 64)
    private String calendarTokenHash;

    /** V127: where a student's agreement stands; {@link ConsentPolicy} says what that opens. Unused for the other roles. */
    @Enumerated(EnumType.STRING)
    @Column(name = "consent_state", nullable = false, length = 20)
    private ConsentState consentState = ConsentState.NOT_ASKED;

    /** V127: the separate agreement that an AI provider may read this student's own photos and questions. */
    @Column(name = "ai_consent", nullable = false)
    private boolean aiConsent;

    /** V140: a made-up student of a teacher's „Clasă de probă"; nobody signs in to it and nothing is ever sent to it. */
    @Column(nullable = false, updatable = false)
    private boolean demo;

    public User(String email, String fullName, Role role) {
        this.email = requireNonBlank(email, "email");
        this.fullName = personName(fullName);
        this.role = Objects.requireNonNull(role, "role");
    }

    /**
     * Creates a local (email/password) account awaiting email verification.
     * The real {@link #role} stays null until an admin approves the requested role.
     */
    public static User registerLocal(String email, String fullName,
                                     String passwordHash, Role requestedRole) {
        User user = new User();
        user.email = requireNonBlank(email, "email");
        user.fullName = personName(fullName);
        user.password = requireNonBlank(passwordHash, "password");
        user.requestedRole = Objects.requireNonNull(requestedRole, "requestedRole");
        // status defaults to PENDING_VERIFICATION, emailVerified to false, role stays null.
        return user;
    }

    /**
     * Creates an account provisioned from a Google login. Google has already
     * verified the email, and the role comes from the access lists, so the
     * account is active immediately.
     */
    public static User registerGoogle(String googleId, String email, String fullName, Role role) {
        User user = new User();
        user.googleId = requireNonBlank(googleId, "googleId");
        user.email = requireNonBlank(email, "email");
        user.fullName = personName(fullName);
        user.role = Objects.requireNonNull(role, "role");
        user.emailVerified = true;
        user.status = AccountStatus.ACTIVE;
        return user;
    }

    /**
     * Creates an account from a Google login that arrived via an invite link. Google
     * has verified the email, but the account still needs admin approval, so it starts
     * at {@code PENDING_APPROVAL} with the invited role recorded as {@link #requestedRole}
     * (the real {@link #role} is assigned on approval).
     */
    public static User registerGoogleInvited(String googleId, String email, String fullName,
                                             Role requestedRole) {
        User user = new User();
        user.googleId = requireNonBlank(googleId, "googleId");
        user.email = requireNonBlank(email, "email");
        user.fullName = personName(fullName);
        user.requestedRole = Objects.requireNonNull(requestedRole, "requestedRole");
        user.emailVerified = true;
        user.status = AccountStatus.PENDING_APPROVAL;
        return user;
    }

    /** A made-up student of a demo class: active, so that it can be enrolled and have papers, but with no way to sign in. */
    public static User demoStudent(String email, String fullName) {
        User user = new User(email, fullName, Role.STUDENT);
        user.demo = true;
        user.status = AccountStatus.ACTIVE;
        user.weeklyDigestEnabled = false;
        return user;
    }

    /** The tour was finished or skipped; a second call keeps the first moment. */
    public void completeTour(Instant now) {
        if (tourCompletedAt == null) tourCompletedAt = Objects.requireNonNull(now, "now");
    }

    /** "Arată din nou turul": it shows at the next page. */
    public void resetTour() {
        tourCompletedAt = null;
    }

    public void hideChecklist(Instant now) {
        if (checklistHiddenAt == null) checklistHiddenAt = Objects.requireNonNull(now, "now");
    }

    public void setWeeklyDigestEnabled(boolean enabled) {
        this.weeklyDigestEnabled = enabled;
    }

    public Instant getTourCompletedAt() {
        return tourCompletedAt;
    }

    public Instant getChecklistHiddenAt() {
        return checklistHiddenAt;
    }

    public boolean isWeeklyDigestEnabled() {
        return weeklyDigestEnabled;
    }

    public LocalTime getQuietFrom() { return quietFrom; }

    public LocalTime getQuietTo() { return quietTo; }

    public void setQuietHours(LocalTime from, LocalTime to) {
        this.quietFrom = Objects.requireNonNull(from, "from");
        this.quietTo = Objects.requireNonNull(to, "to");
    }

    /** The daily reminder's time, kept in steps of five minutes as its job runs; null switches it off. Only for a student. */
    public void remindAt(LocalTime time) {
        if (time != null && role != Role.STUDENT) {
            throw new IllegalArgumentException("Only a student has a study reminder, was " + role);
        }
        this.studyReminderAt = time == null ? null : LocalTime.of(time.getHour(), time.getMinute() / 5 * 5);
    }

    public boolean isMessagesFromParents() { return messagesFromParents; }
    public boolean isParentsOfficeHoursOnly() { return parentsOfficeHoursOnly; }
    public String getOfficeHoursNote() { return officeHoursNote; }

    public void setMessagingPreferences(boolean fromParents, boolean officeHoursOnly, String note) {
        this.messagesFromParents = fromParents;
        this.parentsOfficeHoursOnly = officeHoursOnly;
        this.officeHoursNote = note == null || note.isBlank() ? null : note.strip().substring(0, Math.min(120, note.strip().length()));
    }

    /** Records the stored invite link a brand-new account registered through. */
    public void joinedThrough(Long inviteLinkId) {
        this.inviteLinkId = Objects.requireNonNull(inviteLinkId, "inviteLinkId");
    }

    /** Confirms the email and moves the account to approval. */
    public void verifyEmail() {
        if (status != AccountStatus.PENDING_VERIFICATION) {
            throw new IllegalStateException(
                    "verifyEmail requires PENDING_VERIFICATION but was " + status);
        }
        this.emailVerified = true;
        this.status = AccountStatus.PENDING_APPROVAL;
    }

    /** Admin approves the account and assigns its real role. */
    public void approve(Role role) {
        if (status != AccountStatus.PENDING_APPROVAL) {
            throw new IllegalStateException(
                    "approve requires PENDING_APPROVAL but was " + status);
        }
        this.role = Objects.requireNonNull(role, "role");
        this.status = AccountStatus.ACTIVE;
    }

    /** Admin rejects a pending account. */
    public void reject() {
        if (status != AccountStatus.PENDING_VERIFICATION
                && status != AccountStatus.PENDING_APPROVAL) {
            throw new IllegalStateException(
                    "reject requires a pending account but was " + status);
        }
        this.status = AccountStatus.REJECTED;
    }

    /**
     * Links this student to a parent account. Both must already hold their real role:
     * this account must be a {@link Role#STUDENT} and {@code parent} a {@link Role#PARENT}.
     */
    public void linkParent(User parent) {
        Objects.requireNonNull(parent, "parent");
        if (this.role != Role.STUDENT) {
            throw new IllegalStateException("Only a STUDENT can be linked to a parent, was " + this.role);
        }
        // Through the getter, never the field: `parent` may be a lazy Hibernate proxy (re-linking the parent already
        // loaded in this transaction), whose own fields are null until a method initialises it.
        if (parent.getRole() != Role.PARENT) {
            throw new IllegalStateException("Parent account must have role PARENT, was " + parent.getRole());
        }
        if (parent == this) {
            throw new IllegalArgumentException("An account cannot be its own parent");
        }
        this.parent = parent;
    }

    /** Links this account to a Google identity (account linking). */
    public void linkGoogle(String googleId) {
        this.googleId = requireNonBlank(googleId, "googleId");
    }

    /** Sets the BCrypt password hash for local login. */
    public void setPassword(String passwordHash) {
        this.password = requireNonBlank(passwordHash, "password");
        this.calendarTokenHash = null;
    }

    /** Replaces or revokes the private calendar subscription. */
    public void setCalendarTokenHash(String hash) {
        this.calendarTokenHash = hash;
    }

    /**
     * A new answer about this student's agreement; the one about the AI provider goes with the first, also while it waits
     * for the teacher (it counts only once given: {@link ConsentPolicy#allowsAi}).
     */
    public void changeConsent(ConsentState state, boolean ai) {
        if (role != Role.STUDENT) {
            throw new IllegalArgumentException("Only a student needs an agreement, was " + role);
        }
        this.consentState = Objects.requireNonNull(state, "state");
        this.aiConsent = ai && (state == ConsentState.GIVEN || state == ConsentState.TO_CONFIRM);
    }

    /** Invalidates every access JWT issued before this call. */
    public void invalidateAccessTokens() {
        this.tokenVersion++;
    }

    /**
     * GDPR Art. 17 erasure: anonymise this account in place. Identifying fields are replaced with a
     * deterministic pseudonym and every credential/link is dropped, so retained (anonymised) quiz
     * attempts keep a valid foreign key while the person can no longer be identified or authenticate.
     */
    /** Turns two-step sign-in on with an (encrypted) secret whose first code, of {@code step}, was just accepted. */
    public void enableTwoFactor(String encryptedSecret, long step, Instant now) {
        this.totpSecret = requireNonBlank(encryptedSecret, "encryptedSecret");
        this.totpLastStep = step;
        this.totpEnabledAt = Objects.requireNonNull(now, "now");
    }

    /** Phase 2: the same authenticator secret, sealed again with the current TOTP_ENC_KEY (no re-enrolment). */
    public void rewrapTwoFactorSecret(String encryptedSecret) {
        if (this.totpSecret == null) {
            throw new IllegalStateException("Two-step sign-in is off: nothing to re-encrypt");
        }
        this.totpSecret = requireNonBlank(encryptedSecret, "encryptedSecret");
    }

    public void disableTwoFactor() {
        this.totpSecret = null;
        this.totpLastStep = null;
        this.totpEnabledAt = null;
    }

    /** Records the step of a code just accepted, so it cannot be replayed. */
    public void useTotpStep(long step) {
        this.totpLastStep = step;
    }

    public boolean isTwoFactorEnabled() {
        return totpSecret != null;
    }

    /** Sets this student's extra time; anything but a student, or a step not in {@link ExtraTime#ALLOWED}, is refused. */
    public void changeExtraTime(int percent) {
        if (role != Role.STUDENT) {
            throw new IllegalArgumentException("Only a student has extra time, was " + role);
        }
        if (!ExtraTime.isAllowed(percent)) {
            throw new IllegalArgumentException("Extra time must be one of " + ExtraTime.ALLOWED + ", was " + percent);
        }
        this.extraTimePercent = percent;
    }

    public void erase(String pseudonymEmail, String pseudonymName) {
        this.email = requireNonBlank(pseudonymEmail, "pseudonymEmail");
        this.fullName = requireNonBlank(pseudonymName, "pseudonymName");
        this.password = null;
        this.calendarTokenHash = null;
        this.googleId = null;
        disableTwoFactor();
        this.requestedRole = null;
        this.parent = null;
        this.emailVerified = false;
        this.extraTimePercent = 0; // an accommodation is about the person: it goes with them
        this.studyReminderAt = null;
        this.officeHoursNote = null; // free text a teacher wrote for parents: it may name them
        this.consentState = ConsentState.NOT_ASKED;
        this.aiConsent = false;
        this.erased = true;
        this.erasedAt = Instant.now();
    }

    /**
     * The name as the person typed it, trimmed, with the first letter of each word (and of each part of a hyphenated
     * one) raised: "ioan filip" is stored as "Ioan Filip", so emails and lists show it properly. The rest of a word is
     * left alone, so "McDonald" or an all-caps surname stays as written.
     */
    static String personName(String fullName) {
        String trimmed = requireNonBlank(fullName, "fullName").trim();
        StringBuilder out = new StringBuilder(trimmed.length());
        boolean wordStart = true;
        for (int i = 0; i < trimmed.length(); ) {
            int cp = trimmed.codePointAt(i);
            out.appendCodePoint(wordStart ? Character.toTitleCase(cp) : cp);
            wordStart = Character.isWhitespace(cp) || cp == '-';
            i += Character.charCount(cp);
        }
        return out.toString();
    }

    private static String requireNonBlank(String value, String field) {
        if (value == null || value.isBlank()) {
            throw new IllegalArgumentException(field + " must not be blank");
        }
        return value;
    }
}
