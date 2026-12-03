package ro.mathlms.messaging;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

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
}
