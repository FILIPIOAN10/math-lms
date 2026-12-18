package ro.mathlms.assignment;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface AssignmentRepository extends JpaRepository<Assignment, Long> {

    /** Whether the quiz is already whole-class homework of the class (catch-up homework does not count). */
    boolean existsByQuizIdAndSchoolClassIdAndCatchUpFalse(Long quizId, Long schoolClassId);

    /**
     * Every assignment with its quiz, class and catch-up students loaded in this one query (open-in-view is off), the
     * latest deadline first - the homework list reads all three for each row. A Simulare EN's one-student homework
     * (6.3) is left out: the teacher reads simulations on the student's page.
     */
    @Query("select a from Assignment a join fetch a.quiz join fetch a.schoolClass left join fetch a.studentIds"
            + " where a.quiz.simulation = false order by a.dueAt desc")
    List<Assignment> findAllFetched();

    @Query("select a from Assignment a join fetch a.quiz join fetch a.schoolClass left join fetch a.studentIds"
            + " where a.id = :id")
    Optional<Assignment> findByIdFetched(@Param("id") Long id);

    /** The admin list for one teacher: only their classes' homework, with everything summarise needs in one query. */
    @Query("select distinct a from Assignment a join fetch a.quiz join fetch a.schoolClass left join fetch a.studentIds"
            + " where a.schoolClass.id in :classIds and a.quiz.simulation = false order by a.dueAt desc")
    List<Assignment> findAdminListByClassIdsFetched(@Param("classIds") Collection<Long> classIds);

    /** The assignments of the given classes, quiz and class loaded - what a student's homework list is built from. */
    @Query("select a from Assignment a join fetch a.quiz join fetch a.schoolClass where a.schoolClass.id in :classIds")
    List<Assignment> findBySchoolClassIdsFetched(@Param("classIds") Collection<Long> classIds);

    /** Row lock, so two reminder runs (or two app instances) can never queue the same assignment's reminders twice. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select a from Assignment a where a.id = :id")
    Optional<Assignment> findByIdForUpdate(@Param("id") Long id);

    /** Assignments of a published quiz still waiting for their reminder whose deadline falls in {@code (now, until]}. */
    @Query("select a.id from Assignment a where a.reminderSentAt is null and a.dueAt > :now and a.dueAt <= :until"
            + " and (a.availableFrom is null or a.availableFrom <= :now)"
            + " and a.quiz.status = ro.mathlms.quiz.QuizStatus.PUBLISHED order by a.dueAt")
    List<Long> findIdsDueForReminder(@Param("now") Instant now, @Param("until") Instant until);

    /** Scheduled homework of a published quiz whose release has come and whose bell has not rung, deadline ahead. */
    @Query("select a.id from Assignment a where a.announcedAt is null and a.availableFrom <= :now and a.dueAt > :now"
            + " and a.quiz.status = ro.mathlms.quiz.QuizStatus.PUBLISHED order by a.availableFrom")
    List<Long> findIdsDueForRelease(@Param("now") Instant now);
}
