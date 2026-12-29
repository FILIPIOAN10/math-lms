package ro.mathlms.consent;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

import java.time.Instant;
import java.util.Objects;

/**
 * What is behind a student's {@link ro.mathlms.user.ConsentState}: where the request went, who answered, when, and
 * which version of the privacy page they had in front of them. A parent's answer the student took back stays here, so it
 * is known who opens the account again. One row per student; the journal keeps the history.
 */
@Entity
@Table(name = "student_consents")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class StudentConsent {

    @Id
    @Column(name = "student_id")
    private Long studentId;

    @Column(name = "parent_email")
    private String parentEmail;

    /** Opens the parent's page from the email; null when no parent's link is good any more. */
    @Column(name = "link_code", length = 40)
    private String linkCode;

    /** Is {@link #parentEmail} known to be a parent's: a linked account's, or written or confirmed by the teacher? */
    @Column(name = "address_confirmed", nullable = false)
    private boolean addressConfirmed;

    /** When the request last went to {@link #parentEmail}. */
    @Column(name = "sent_at")
    private Instant sentAt;

    @Enumerated(EnumType.STRING)
    @Column(name = "answered_by", length = 20)
    private AnsweredBy answeredBy;

    @Column(name = "answered_at")
    private Instant answeredAt;

    /** As the parent typed it, or the name of their account. */
    @Column(name = "parent_name")
    private String parentName;

    @Column(name = "notice_version", length = 20)
    private String noticeVersion;

    /** The account the answer was given from (the student, the parent, the teacher); null for the emailed link. */
    @Column(name = "recorded_by")
    private Long recordedBy;

    /** The parent said no and asked for the child's data to be deleted: an admin's "Șterge elevul". */
    @Column(name = "erasure_requested_at")
    private Instant erasureRequestedAt;

    public StudentConsent(Long studentId) {
        this.studentId = Objects.requireNonNull(studentId, "studentId");
    }

    /**
     * The request goes to this address. The same one keeps its link, so an earlier email still works, and stays as
     * confirmed as it was.
     */
    public void ask(String email, boolean confirmed, String newCode, Instant now) {
        forgetAnswer();
        boolean same = email.equalsIgnoreCase(parentEmail);
        if (linkCode == null || !same) {
            linkCode = newCode;
        }
        addressConfirmed = confirmed || same && addressConfirmed;
        parentEmail = email;
        sentAt = now;
    }

    public void answer(AnsweredBy by, String name, String version, Long account, Instant now) {
        answeredBy = by;
        answeredAt = now;
        parentName = name;
        noticeVersion = version;
        recordedBy = account;
        erasureRequestedAt = null;
        if (by == AnsweredBy.STUDENT) {
            forgetParent();
        }
    }

    /** The teacher knows who answered: from now on this parent's link needs nobody else. */
    public void confirm() {
        if (answeredBy == AnsweredBy.PARENT_EMAIL) {
            addressConfirmed = true;
        }
    }

    public void requestErasure(Instant now) {
        erasureRequestedAt = now;
    }

    /** Back to the start: the student is asked again, and no earlier link answers for them. */
    public void startOver() {
        forgetAnswer();
        forgetParent();
    }

    private void forgetAnswer() {
        answeredBy = null;
        answeredAt = null;
        parentName = null;
        noticeVersion = null;
        recordedBy = null;
        erasureRequestedAt = null;
    }

    private void forgetParent() {
        parentEmail = null;
        linkCode = null;
        addressConfirmed = false;
        sentAt = null;
    }
}
