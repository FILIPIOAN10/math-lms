package ro.mathlms.notification;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

import java.time.Instant;

/** One bell notification (V86). The recipient is a plain id; the row goes with the account (ON DELETE CASCADE). */
@Entity
@Table(name = "notifications")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class Notification {

    static final int TITLE_MAX = 200;
    static final int BODY_MAX = 500;
    static final int LINK_MAX = 300;

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 40)
    private NotificationType type;

    @Column(nullable = false, length = TITLE_MAX)
    private String title;

    @Column(length = BODY_MAX)
    private String body;

    @Column(length = LINK_MAX)
    private String link;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "read_at")
    private Instant readAt;

    Notification(Long userId, NotificationType type, String title, String body, String link, Instant createdAt) {
        this.userId = userId;
        this.type = type;
        String cutTitle = cut(title, TITLE_MAX);
        this.title = cutTitle == null || cutTitle.isBlank() ? "—" : cutTitle;
        this.body = cut(body, BODY_MAX);
        // A link is a route: never cut (a cut one would lead nowhere), dropped when too long.
        this.link = link == null || link.length() > LINK_MAX ? null : link;
        this.createdAt = createdAt;
    }

    /** Marks it read; a second call keeps the first moment. */
    void markRead(Instant now) {
        if (readAt == null) {
            readAt = now;
        }
    }

    private static String cut(String text, int max) {
        if (text == null) {
            return null;
        }
        String flat = text.strip();
        return flat.length() <= max ? flat : flat.substring(0, max - 1) + "…";
    }
}
