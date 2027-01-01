package ro.mathlms.quiz;

import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Limit;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface QuizAttemptRepository extends JpaRepository<QuizAttempt, Long> {

    /** Loads each attempt's quiz in the same query — the list reads its title (no N+1). */
    @EntityGraph(attributePaths = "quiz")
    List<QuizAttempt> findByStudentIdOrderByStartedAtDesc(Long studentId);

    /** A student's graded attempts, oldest first, with the quiz fetched (its title feeds the progress chart). */
    @EntityGraph(attributePaths = "quiz")
    List<QuizAttempt> findByStudentIdAndStatusAndModeOrderBySubmittedAtAsc(
            Long studentId, QuizAttemptStatus status, AttemptMode mode);

    List<QuizAttempt> findByQuizId(Long quizId);

    List<QuizAttempt> findByQuizIdAndStatus(Long quizId, QuizAttemptStatus status);

    /**
     * The attempt that counts for each student of a quiz: their highest grade, the earlier one on a tie - the input of the
     * teacher's average and distribution. A practice has no score and is never part of the statistics.
     */
    @Query(nativeQuery = true, value = """
            select distinct on (a.student_id) a.id as attemptId, a.score as score
              from quiz_attempts a
             where a.quiz_id = :quizId and a.status = 'GRADED' and a.mode = 'TEST' and a.score is not null
             order by a.student_id, a.score desc, a.id
            """)
    List<CountedAttemptRow> findCountedAttempts(@Param("quizId") Long quizId);

    interface CountedAttemptRow {
        Long getAttemptId();

        Integer getScore();
    }

    /** {@link #findCountedAttempts} with whose paper it is - „Pe elevi" on the statistics page. */
    @Query(nativeQuery = true, value = """
            select distinct on (a.student_id) a.id as attemptId, a.student_id as studentId,
                   u.full_name as fullName, a.score as score, a.parent_seen_at as parentSeenAt
              from quiz_attempts a join users u on u.id = a.student_id
             where a.quiz_id = :quizId and a.status = 'GRADED' and a.mode = 'TEST' and a.score is not null
             order by a.student_id, a.score desc, a.id
            """)
    List<CountedPaperRow> findCountedPapers(@Param("quizId") Long quizId);

    interface CountedPaperRow {
        Long getAttemptId();

        Long getStudentId();

        String getFullName();

        Integer getScore();

        Instant getParentSeenAt();
    }

    /**
     * {@link #findCountedAttempts} for several quizzes at once, and only for these students: one row per (quiz,
     * student) with the score that counts - the class gradebook. Neither list may be empty.
     */
    @Query(nativeQuery = true, value = """
            select distinct on (a.quiz_id, a.student_id)
                   a.quiz_id as quizId, a.student_id as studentId, a.score as score,
                   (select sum(r.corrected_points) from item_responses r where r.attempt_id = a.id) as corrected
              from quiz_attempts a
             where a.quiz_id in (:quizIds) and a.student_id in (:studentIds)
               and a.status = 'GRADED' and a.mode = 'TEST' and a.score is not null
             order by a.quiz_id, a.student_id, a.score desc, a.id
            """)
    List<CountedGradeRow> findCountedGrades(@Param("quizIds") Collection<Long> quizIds,
                                            @Param("studentIds") Collection<Long> studentIds);

    /**
     * {@link #findCountedGrades} limited to the papers handed in between {@code from} (inclusive) and {@code to}
     * (exclusive): the gradebook of a period (a semester). The highest grade counts within the period, and each row
     * carries when that paper was handed in.
     */
    @Query(nativeQuery = true, value = """
            select distinct on (a.quiz_id, a.student_id)
                   a.quiz_id as quizId, a.student_id as studentId, a.score as score, a.submitted_at as submittedAt,
                   (select sum(r.corrected_points) from item_responses r where r.attempt_id = a.id) as corrected
              from quiz_attempts a
             where a.quiz_id in (:quizIds) and a.student_id in (:studentIds)
               and a.status = 'GRADED' and a.mode = 'TEST' and a.score is not null
               and a.submitted_at >= :from and a.submitted_at < :to
             order by a.quiz_id, a.student_id, a.score desc, a.id
            """)
    List<DatedGradeRow> findCountedGradesBetween(@Param("quizIds") Collection<Long> quizIds,
                                                   @Param("studentIds") Collection<Long> studentIds,
                                                   @Param("from") java.time.Instant from,
                                                   @Param("to") java.time.Instant to);

    interface DatedGradeRow {
        Long getQuizId();

        Long getStudentId();

        Integer getScore();

        /** What the paper's corrections earned (V142); null = none tried. */
        Integer getCorrected();

        java.time.Instant getSubmittedAt();
    }

    interface CountedGradeRow {
        Long getQuizId();

        Long getStudentId();

        Integer getScore();

        /** What the paper's corrections earned (V142); null = none tried. */
        Integer getCorrected();
    }

    /** The open attempt in the app; a printed sheet's attempt (7.3) is reopened only through its QR code. */
    @Query("select a from QuizAttempt a where a.quiz.id = :quizId and a.student.id = :studentId"
            + " and a.status = :status and a.mode = :mode and a.paperPrint is null")
    Optional<QuizAttempt> findByQuizIdAndStudentIdAndStatusAndMode(@Param("quizId") Long quizId,
            @Param("studentId") Long studentId, @Param("status") QuizAttemptStatus status,
            @Param("mode") AttemptMode mode);

    /** The graded test the student has open at this quiz, in the app or on a printed sheet: never more than one. */
    @Query("select a from QuizAttempt a where a.quiz.id = :quizId and a.student.id = :studentId"
            + " and a.status = ro.mathlms.quiz.QuizAttemptStatus.IN_PROGRESS and a.mode = ro.mathlms.quiz.AttemptMode.TEST")
    Optional<QuizAttempt> findOpenTest(@Param("quizId") Long quizId, @Param("studentId") Long studentId);

    /** 7.3: the student's attempt behind one printing (one per student, V103). */
    Optional<QuizAttempt> findByPaperPrintIdAndStudentId(Long paperPrintId, Long studentId);

    List<QuizAttempt> findByPaperPrintId(Long paperPrintId);

    /**
     * Loads the attempt with a row lock (SELECT ... FOR UPDATE) held until the transaction ends, so
     * answering, uploading and submitting the same attempt run one after another, never interleaved.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select a from QuizAttempt a where a.id = :id")
    Optional<QuizAttempt> findByIdForUpdate(@Param("id") Long id);

    /**
     * Every attempt at the test this question is in, locked like {@link #findByIdForUpdate}: a corrected answer key marks
     * them all again, and none may be handed in or graded halfway. In id order, so two such requests cannot each hold a
     * paper the other one waits for.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select a from QuizAttempt a where a.quiz.id = (select i.quiz.id from QuizItem i where i.id = :itemId) order by a.id")
    List<QuizAttempt> findByItemIdForUpdate(@Param("itemId") Long itemId);

    /**
     * In-progress attempts whose deadline is before {@code cutoff} (the expiry job passes now minus the grace
     * period). Ids only: each one is then handed in under its own lock and transaction.
     */
    @Query("select a.id from QuizAttempt a where a.status = ro.mathlms.quiz.QuizAttemptStatus.IN_PROGRESS "
            + "and a.deadlineAt is not null and a.deadlineAt < :cutoff order by a.deadlineAt")
    List<Long> findOverdueIds(@Param("cutoff") Instant cutoff);

    /** How many in-progress attempts are past {@code cutoff} — what the expiry job still has to hand in (a gauge). */
    @Query("select count(a) from QuizAttempt a where a.status = ro.mathlms.quiz.QuizAttemptStatus.IN_PROGRESS "
            + "and a.deadlineAt is not null and a.deadlineAt < :cutoff")
    long countOverdue(@Param("cutoff") Instant cutoff);

    /**
     * The graded-TEST attempts of the given students at one quiz, started at or after {@code since}, with the student
     * loaded - the input of the homework progress (a practice or an attempt from before the assignment never counts).
     */
    @Query("select a from QuizAttempt a join fetch a.student where a.quiz.id = :quizId and a.student.id in :studentIds"
            + " and a.mode = ro.mathlms.quiz.AttemptMode.TEST and a.startedAt >= :since")
    List<QuizAttempt> findForAssignment(@Param("quizId") Long quizId,
                                        @Param("studentIds") java.util.Collection<Long> studentIds,
                                        @Param("since") Instant since);

    /**
     * {@link #findForAssignment} for several quizzes in one query - the homework list's progress. {@code since} is the
     * earliest homework's creation: each homework's own start is applied in memory (see AssignmentProgress).
     */
    @Query("select a from QuizAttempt a join fetch a.student where a.quiz.id in :quizIds and a.student.id in :studentIds"
            + " and a.mode = ro.mathlms.quiz.AttemptMode.TEST and a.startedAt >= :since")
    List<QuizAttempt> findForAssignments(@Param("quizIds") java.util.Collection<Long> quizIds,
                                         @Param("studentIds") java.util.Collection<Long> studentIds,
                                         @Param("since") Instant since);

    /** One student's attempts at several quizzes, quiz loaded - what their homework list is built from. */
    @EntityGraph(attributePaths = "quiz")
    List<QuizAttempt> findByStudentIdAndQuizIdIn(Long studentId, java.util.Collection<Long> quizIds);

    /** The student's latest attempt in this status and mode, quiz loaded (an open graded test closes the AI box). */
    @EntityGraph(attributePaths = "quiz")
    Optional<QuizAttempt> findFirstByStudentIdAndStatusAndModeOrderByStartedAtDesc(
            Long studentId, QuizAttemptStatus status, AttemptMode mode);

    /** Whether the student ever opened this quiz - then its questions (and their pictures) are theirs to see again. */
    boolean existsByStudentIdAndQuizId(Long studentId, Long quizId);

    boolean existsByStudentIdAndQuizIdAndStatus(Long studentId, Long quizId, QuizAttemptStatus status);

    /** Whether any of these students (a parent's children) has an attempt at the quiz. */
    boolean existsByStudentIdInAndQuizId(java.util.Collection<Long> studentIds, Long quizId);

    /** The teacher's grading queue: attempts in one status, with quiz + student fetched up front. */
    @Query("select a from QuizAttempt a join fetch a.quiz q left join fetch q.schoolClass join fetch a.student "
            + "where a.status = :status and a.mode = ro.mathlms.quiz.AttemptMode.TEST order by a.submittedAt asc")
    List<QuizAttempt> findByStatusForGrading(@Param("status") QuizAttemptStatus status);

    /**
     * One page of the graded papers, newest first (F7: this list only grows). Keyset on the id ({@code beforeId} = the
     * last id of the page before, null for the first page), so a page never shifts while grades come in. A teacher's
     * own tests only ({@code teacherId}), filtered here so every page is full; null = every test (an ADMIN).
     */
    @Query("select a from QuizAttempt a join fetch a.quiz q left join fetch q.schoolClass join fetch a.student "
            + "where a.status = ro.mathlms.quiz.QuizAttemptStatus.GRADED and a.mode = ro.mathlms.quiz.AttemptMode.TEST "
            + "and (:teacherId is null or q.teacherId = :teacherId) and (:beforeId is null or a.id < :beforeId) "
            + "order by a.id desc")
    List<QuizAttempt> findGradedPage(@Param("teacherId") Long teacherId, @Param("beforeId") Long beforeId,
                                     Limit limit);

    /** GDPR erasure: the teacher's comment on a paper is free text about the student - it goes, the grade stays. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("update QuizAttempt a set a.teacherComment = null where a.student.id = :userId")
    void clearTeacherCommentsByStudentId(@Param("userId") Long userId);

    /** Every attempt of these students with its quiz - what the mastery map is computed from (E6). */
    @Query("select a from QuizAttempt a join fetch a.quiz where a.student.id in :studentIds")
    List<QuizAttempt> findByStudentIdsFetchQuiz(@Param("studentIds") java.util.Collection<Long> studentIds);

    /**
     * Each student's latest graded test with what it was worth, for the list of students. Practice has no grade and a
     * test worth no points has none either, so neither counts.
     */
    @Query(nativeQuery = true, value = LAST_RESULTS + LAST_RESULTS_ORDER)
    List<LastResultRow> findLastResults();

    /** {@link #findLastResults} for these students only (a teacher's list), filtered in the query. */
    @Query(nativeQuery = true, value = LAST_RESULTS + " and a.student_id in (:studentIds)" + LAST_RESULTS_ORDER)
    List<LastResultRow> findLastResultsOf(@Param("studentIds") Collection<Long> studentIds);

    String LAST_RESULTS = """
            select distinct on (a.student_id)
                   a.student_id as studentId, a.score as score, m.total as maxScore
              from quiz_attempts a
              join users u on u.id = a.student_id and u.erased = false
              join (select quiz_id, sum(points) as total from quiz_items where deleted_at is null group by quiz_id) m on m.quiz_id = a.quiz_id
             where a.status = 'GRADED' and a.mode = 'TEST' and a.score is not null and m.total > 0""";

    String LAST_RESULTS_ORDER = " order by a.student_id, a.submitted_at desc nulls last, a.id desc";

    interface LastResultRow {
        Long getStudentId();

        Integer getScore();

        Long getMaxScore();
    }

    /** 6.3: the tests that are someone else's EN simulation (generated for one student, assigned to the class). */
    @Query("select distinct a.quiz.id from QuizAttempt a where a.simulation = true and a.student.id <> :studentId")
    List<Long> findOthersSimulationQuizIds(@Param("studentId") Long studentId);
}
