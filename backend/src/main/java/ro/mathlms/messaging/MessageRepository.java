package ro.mathlms.messaging;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Collection;
import java.util.List;

public interface MessageRepository extends JpaRepository<Message, Long> {
    List<Message> findAllByConversationIdInOrderByCreatedAtAscIdAsc(java.util.Collection<Long> conversationIds);
    List<Message> findTop30ByConversationIdOrderByCreatedAtDescIdDesc(Long conversationId);
    List<Message> findTop30ByConversationIdAndIdLessThanOrderByCreatedAtDescIdDesc(Long conversationId, Long beforeId);
    java.util.Optional<Message> findFirstByConversationIdOrderByCreatedAtDescIdDesc(Long conversationId);

    @Query(value = "select exists(select 1 from messages where conversation_id = :conversationId"
            + " and deleted_at is null and :name = any(images))", nativeQuery = true)
    boolean imageBelongsToConversation(@Param("conversationId") Long conversationId, @Param("name") String name);

    @Query("select count(m) from Message m where m.conversationId = :conversationId and m.senderId <> :viewerId"
            + " and m.deletedAt is null and m.createdAt > :after")
    long countUnread(@Param("conversationId") Long conversationId, @Param("viewerId") Long viewerId,
                     @Param("after") Instant after);

    interface UnreadTotal {
        Long getConversationId();
        long getTotal();
    }

    /** The unread counts of one inbox page in a single query (conversations with none are simply missing). */
    @Query("""
            select m.conversationId as conversationId, count(m) as total from Message m
            where m.conversationId in :conversationIds and m.senderId <> :viewerId and m.deletedAt is null
              and m.createdAt > coalesce((select r.lastReadAt from ConversationRead r
                  where r.conversationId = m.conversationId and r.userId = :viewerId), :epoch)
            group by m.conversationId
            """)
    List<UnreadTotal> countUnreadForPage(@Param("conversationIds") Collection<Long> conversationIds,
            @Param("viewerId") Long viewerId, @Param("epoch") Instant epoch);
}
