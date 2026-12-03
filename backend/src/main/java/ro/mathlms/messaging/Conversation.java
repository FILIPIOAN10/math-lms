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

import java.time.Instant;

@Entity
@Table(name = "conversations")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class Conversation {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "teacher_id", nullable = false)
    private Long teacherId;

    @Column(name = "other_id", nullable = false)
    private Long otherId;

    @Column(name = "student_id")
    private Long studentId;

    @Column(name = "attempt_id")
    private Long attemptId;

    @Column(name = "item_id")
    private Long itemId;

    @Column(length = 200)
    private String subject;

    @Column(name = "resolved_at")
    private Instant resolvedAt;

    @Column(name = "last_message_at", nullable = false)
    private Instant lastMessageAt;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    public Conversation(Long teacherId, Long otherId, Long studentId, Long attemptId, Long itemId,
                        String subject, Instant createdAt) {
        this.teacherId = teacherId;
        this.otherId = otherId;
        this.studentId = studentId;
        this.attemptId = attemptId;
        this.itemId = itemId;
        this.subject = subject == null || subject.isBlank() ? null : subject.strip().substring(0, Math.min(200, subject.strip().length()));
        this.createdAt = createdAt;
        this.lastMessageAt = createdAt;
    }

    public void messageAdded(Instant at) {
        this.lastMessageAt = at;
        this.resolvedAt = null;
    }

    public void resolve(Instant at) { this.resolvedAt = at; }
}
