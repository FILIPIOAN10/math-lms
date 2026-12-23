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

    /** Whether any class, or any student of one, has the quiz as homework. */
    boolean existsByQuizId(Long quizId);

    /**
     * Every assignment with its quiz, class and catch-up students loaded in this one query (open-in-view is off), the
     * latest deadline first - the homework list reads all three for each row. A Simulare EN's one-student homework
     * (6.3) is left out: the teacher reads simulations on the student's page. So is the homework of a class in the
     * archive: its results are in the class's gradebook.
     */
    @Query("select a from Assignment a join fetch a.quiz join fetch a.schoolClass left join fetch a.studentIds"
            + " where a.quiz.simulation = false and a.schoolClass.archivedAt is null order by a.dueAt desc")
    List<Assignment> findAllFetched();

    @Query("select a from Assignment a join fetch a.quiz join fetch a.schoolClass left join fetch a.studentIds"
            + " where a.id = :id")
    Optional<Assignment> findByIdFetched(@Param("id") Long id);

    /** The admin list for one teacher: only their classes' homework, with everything summarise needs in one query. */
    @Query("select distinct a from Assignment a join fetch a.quiz join fetch a.schoolClass left join fetch a.studentIds"
            + " where a.schoolClass.id in :classIds and a.quiz.simulation = false and a.schoolClass.archivedAt is null"
            + " order by a.dueAt desc")
    List<Assignment> findAdminListByClassIdsFetched(@Param("classIds") Collection<Long> classIds);

    /** The assignments of the given classes, quiz and class loaded - what a student's homework list is built from. */
    @Query("select a from Assignment a join fetch a.quiz join fetch a.schoolClass where a.schoolClass.id in :classIds")
    List<Assignment> findBySchoolClassIdsFetched(@Param("classIds") Collection<Long> classIds);

    /** The tests the whole class has as homework due after {@code after}, scheduled ones too: what it works on now. */
    @Query("select a.quiz.id from Assignment a where a.schoolClass.id = :classId and a.catchUp = false and a.dueAt > :after")
    List<Long> findQuizIdsDueAfter(@Param("classId") Long classId, @Param("after") Instant after);

    /** Row lock, so two reminder runs (or two app instances) can never queue the same assignment's reminders twice. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select a from Assignment a where a.id = :id")
    Optional<Assignment> findByIdForUpdate(@Param("id") Long id);

    /**
     * Assignments of a published quiz still waiting for their reminder whose deadline falls in {@code (now, until]}; not
     * of a class in the archive.
     */
    @Query("select a.id from Assignment a where a.reminderSentAt is null and a.dueAt > :now and a.dueAt <= :until"
            + " and (a.availableFrom is null or a.availableFrom <= :now) and a.schoolClass.archivedAt is null"
            + " and a.quiz.status = ro.mathlms.quiz.QuizStatus.PUBLISHED order by a.dueAt")
    List<Long> findIdsDueForReminder(@Param("now") Instant now, @Param("until") Instant until);

    /**
     * Scheduled homework of a published quiz whose release has come and whose bell has not rung, deadline ahead; not of a
     * class in the archive.
     */
    @Query("select a.id from Assignment a where a.announcedAt is null and a.availableFrom <= :now and a.dueAt > :now"
            + " and a.schoolClass.archivedAt is null"
            + " and a.quiz.status = ro.mathlms.quiz.QuizStatus.PUBLISHED order by a.availableFrom")
    List<Long> findIdsDueForRelease(@Param("now") Instant now);
}
