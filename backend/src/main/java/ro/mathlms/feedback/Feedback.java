package ro.mathlms.feedback;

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
import ro.mathlms.user.Role;
import ro.mathlms.user.User;

import java.time.Instant;

/** A message to the admin about something that does not work ({@code feedback}, V131). */
@Entity
@Table(name = "feedback")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class Feedback {

    static final int MAX_MESSAGE = 2000;
    static final int MAX_PAGE = 300;
    private static final int MAX_USER_AGENT = 300;

    public enum Status {
        NEW, RESOLVED
    }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "user_id")
    private User user;

    /** The role they had then. */
    @Enumerated(EnumType.STRING)
    @Column(length = 16)
    private Role role;

    @Column(length = MAX_PAGE)
    private String page;

    @Column(nullable = false, columnDefinition = "text")
    private String message;

    @Column(name = "user_agent", length = MAX_USER_AGENT)
    private String userAgent;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 16)
    private Status status = Status.NEW;

    /** The admin's answer (V134), read by the author only; null = none yet. */
    @Column(columnDefinition = "text")
    private String reply;

    @Column(name = "replied_at")
    private Instant repliedAt;

    Feedback(User user, String message, String page, String userAgent, Instant createdAt) {
        this.user = user;
        this.role = user.getRole();
        this.message = message.strip();
        this.page = page;
        this.userAgent = userAgent == null ? null : userAgent.substring(0, Math.min(userAgent.length(), MAX_USER_AGENT));
        this.createdAt = createdAt;
    }

    void mark(Status status) {
        this.status = status;
    }

    /** Answers the author, which also solves it; a second answer replaces the first. */
    void answer(String reply, Instant now) {
        this.reply = reply.strip();
        this.repliedAt = now;
        this.status = Status.RESOLVED;
    }
}
