package ro.mathlms.messaging;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

public interface ConversationRepository extends JpaRepository<Conversation, Long> {
    @Query("select c from Conversation c where c.teacherId = :userId or c.otherId = :userId or c.studentId = :userId order by c.createdAt")
    List<Conversation> findAllByParticipantOrSubjectStudent(@Param("userId") Long userId);
    List<Conversation> findAllByTeacherIdOrderByLastMessageAtDescIdDesc(Long teacherId);
    List<Conversation> findAllByOtherIdOrderByLastMessageAtDescIdDesc(Long otherId);
    Optional<Conversation> findByTeacherIdAndOtherIdAndStudentIdAndAttemptIdIsNull(
            Long teacherId, Long otherId, Long studentId);
    Optional<Conversation> findByOtherIdAndAttemptIdAndItemId(Long otherId, Long attemptId, Long itemId);
    List<Conversation> findAllByStudentIdAndAttemptIdIsNotNull(Long studentId);

    /**
     * One batch of an inbox, newest first, with the list filter applied in the database. Read rights are still checked
     * in Java (MessagingAccess) on what comes back, so this only narrows what is loaded. A question on a paper that
     * nobody wrote in yet stays out: opened from the paper and left, it would show the same person twice.
     */
    @Query("""
            select c from Conversation c
            where ((:staff = true and c.teacherId = :actorId) or (:staff = false and c.otherId = :actorId))
              and (c.attemptId is null or exists (select m.id from Message m where m.conversationId = c.id))
              and (:filter = 'all'
                or (:filter = 'attempts' and c.attemptId is not null)
                or (:filter = 'students' and :staff = true and exists (
                    select u.id from User u where u.id = c.otherId and u.role = ro.mathlms.user.Role.STUDENT))
                or (:filter = 'parents' and :staff = true and exists (
                    select u.id from User u where u.id = c.otherId and u.role = ro.mathlms.user.Role.PARENT))
                or (:filter = 'unread' and exists (
                    select m.id from Message m
                    where m.conversationId = c.id and m.senderId <> :actorId and m.deletedAt is null
                      and m.createdAt > coalesce((select r.lastReadAt from ConversationRead r
                          where r.conversationId = c.id and r.userId = :actorId), :epoch))))
            order by c.lastMessageAt desc, c.id desc
            """)
    List<Conversation> findInboxCandidates(@Param("actorId") Long actorId, @Param("staff") boolean staff,
            @Param("filter") String filter, @Param("epoch") Instant epoch, Pageable pageable);
}
