package ro.mathlms.messaging;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.IdClass;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

import java.time.Instant;

@Entity
@Table(name = "conversation_reads")
@IdClass(ConversationReadId.class)
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class ConversationRead {
    @Id @Column(name = "conversation_id", nullable = false)
    private Long conversationId;
    @Id @Column(name = "user_id", nullable = false)
    private Long userId;
    @Column(name = "last_read_at", nullable = false)
    private Instant lastReadAt;

    public ConversationRead(Long conversationId, Long userId, Instant lastReadAt) {
        this.conversationId = conversationId;
        this.userId = userId;
        this.lastReadAt = lastReadAt;
    }

    public void markRead(Instant at) { this.lastReadAt = at; }
}
