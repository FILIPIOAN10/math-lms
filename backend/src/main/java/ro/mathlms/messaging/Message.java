package ro.mathlms.messaging;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.Instant;

@Entity
@Table(name = "messages")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class Message {
    public static final int BODY_MAX = 4000;

    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "conversation_id", nullable = false)
    private Long conversationId;

    @Column(name = "sender_id", nullable = false)
    private Long senderId;

    @Column(nullable = false, columnDefinition = "TEXT")
    private String body;

    @JdbcTypeCode(SqlTypes.ARRAY)
    @Column(nullable = false, columnDefinition = "text[]")
    private String[] images = new String[0];

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "deleted_at")
    private Instant deletedAt;

    public Message(Long conversationId, Long senderId, String body, Instant createdAt) {
        if (body == null || body.isBlank() || body.length() > BODY_MAX) {
            throw new IllegalArgumentException("Message body must contain 1–4000 characters");
        }
        this.conversationId = conversationId;
        this.senderId = senderId;
        this.body = body.strip();
        this.createdAt = createdAt;
    }

    public void setImages(String[] images) { this.images = images == null ? new String[0] : images.clone(); }
    public void delete(Instant at) { this.deletedAt = at; }
}
