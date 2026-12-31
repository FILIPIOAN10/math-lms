package ro.mathlms.feedback;

import org.springframework.data.domain.Limit;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;

public interface FeedbackRepository extends JpaRepository<Feedback, Long> {

    @EntityGraph(attributePaths = "user")
    List<Feedback> findByStatusInOrderByIdDesc(Collection<Feedback.Status> statuses, Limit limit);

    List<Feedback> findByUserIdOrderById(Long userId);

    @Modifying
    @Query("delete from Feedback f where f.user.id = :userId")
    void deleteByUserId(@Param("userId") Long userId);
}
