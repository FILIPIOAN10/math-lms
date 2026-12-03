package ro.mathlms.messaging;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface ConversationReadRepository extends JpaRepository<ConversationRead, ConversationReadId> {
    Optional<ConversationRead> findByConversationIdAndUserId(Long conversationId, Long userId);
}
