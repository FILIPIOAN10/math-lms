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

    /** The newest message of each conversation, a deleted one too; a conversation without any is missing. */
    @Query(value = "select distinct on (conversation_id) * from messages where conversation_id in (:conversationIds)"
            + " order by conversation_id, created_at desc, id desc", nativeQuery = true)
    List<Message> findLatestOfEach(@Param("conversationIds") Collection<Long> conversationIds);

    @Query(value = "select exists(select 1 from messages where conversation_id = :conversationId"
            + " and deleted_at is null and :name = any(images))", nativeQuery = true)
    boolean imageBelongsToConversation(@Param("conversationId") Long conversationId, @Param("name") String name);

    interface UnreadTotal {
        Long getConversationId();
        long getTotal();
    }

    /** The unread counts of these conversations in a single query (those with none are simply missing). */
    @Query("""
            select m.conversationId as conversationId, count(m) as total from Message m
            where m.conversationId in :conversationIds and m.senderId <> :viewerId and m.deletedAt is null
              and m.createdAt > coalesce((select r.lastReadAt from ConversationRead r
                  where r.conversationId = m.conversationId and r.userId = :viewerId), :epoch)
            group by m.conversationId
            """)
    List<UnreadTotal> countUnread(@Param("conversationIds") Collection<Long> conversationIds,
            @Param("viewerId") Long viewerId, @Param("epoch") Instant epoch);
}
