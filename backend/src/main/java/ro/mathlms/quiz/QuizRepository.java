package ro.mathlms.quiz;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

/**
 * The summary DTO shows the class name and open-in-view is off, so every query whose result is
 * mapped to a DTO fetches {@code schoolClass} up front instead of lazy-loading it later.
 */
public interface QuizRepository extends JpaRepository<Quiz, Long> {

    /**
     * The tests of one class, oldest first: made for it, or given to it as homework (a test open to everybody that
     * the class got as homework counts too). The columns of the class gradebook.
     */
    @Query("select q from Quiz q where q.schoolClass.id = :classId"
            + " or q.id in (select a.quiz.id from Assignment a where a.schoolClass.id = :classId) order by q.id")
    List<Quiz> findOfClass(@Param("classId") Long classId);

    /** Extra attempts one student was given at one test, 0 = none (see {@link AttemptGrant}). */
    @Query("select coalesce(sum(g.extra), 0) from AttemptGrant g where g.quiz.id = :quizId and g.student.id = :studentId")
    long extraAttempts(@Param("quizId") Long quizId, @Param("studentId") Long studentId);

    /** Every extra-attempt grant of one student - their quiz list reads them in one query. */
    @Query("select g from AttemptGrant g where g.student.id = :studentId")
    List<AttemptGrant> findAttemptGrants(@Param("studentId") Long studentId);

    /** The grile and numbers these papers got wrong or left blank, not tried again yet (V142, see {@link AnswerKeys}). */
    @Query("select new ro.mathlms.quiz.OpenCorrection(a.id, i.id) from QuizAttempt a, QuizItem i"
            + " where i.quiz = a.quiz and a.id in :attemptIds and i.type <> ro.mathlms.quiz.QuizItemType.OPEN"
            + " and not exists (select r.id from ItemResponse r where r.attempt = a and r.item = i"
            + " and (r.correct = true or r.correctedAt is not null))")
    List<OpenCorrection> findOpenCorrections(@Param("attemptIds") Collection<Long> attemptIds);

    /** Every extra-attempt grant of these students, in one query (whose answer key they may see, see {@link AnswerKeys}). */
    @Query("select g from AttemptGrant g where g.student.id in :studentIds")
    List<AttemptGrant> findAttemptGrantsOf(@Param("studentIds") Collection<Long> studentIds);

    /**
     * {@link #findHomeworkGiven} for several students at once: when each quiz was last given as homework to each of them -
     * whole-class homework of one of the classes they attend now, or catch-up homework they were chosen for.
     */
    // A homework scheduled for later counts too: a retake is coming, so the answer key stays hidden meanwhile.
    @Query("select new ro.mathlms.quiz.StudentHomeworkGiven(e.student.id, a.quiz.id,"
            + " max(coalesce(a.availableFrom, a.createdAt)))"
            + " from Enrollment e, Assignment a"
            + " where a.schoolClass.id = e.schoolClass.id and e.student.id in :studentIds"
            + " and a.schoolClass.archivedAt is null"
            + " and (a.catchUp = false or e.student.id member of a.studentIds)"
            + " group by e.student.id, a.quiz.id")
    List<StudentHomeworkGiven> findHomeworkGivenTo(@Param("studentIds") Collection<Long> studentIds);

    /** Whether this account still owns a test (it must hand it over before erasing itself). */
    boolean existsByTeacherId(Long teacherId);

    @Override
    @EntityGraph(attributePaths = "schoolClass")
    List<Quiz> findAll();

    @Override
    @EntityGraph(attributePaths = "schoolClass")
    Optional<Quiz> findById(Long id);

    /** Every test that is not a template, a student's simulation nor an exit ticket (the list an ADMIN sees), filtered in the database. */
    @EntityGraph(attributePaths = "schoolClass")
    List<Quiz> findByTemplateFalseAndSimulationFalseAndExitTicketFalse();

    /** Every template, newest first (an ADMIN's "Șabloane"). */
    @EntityGraph(attributePaths = "schoolClass")
    List<Quiz> findByTemplateTrueOrderByIdDesc();

    /** One teacher's templates, newest first. */
    @EntityGraph(attributePaths = "schoolClass")
    List<Quiz> findByTeacherIdAndTemplateTrueOrderByIdDesc(Long teacherId);

    /**
     * The ids of every test (templates too, exit tickets not: copies): the question bank of an ADMIN, without loading
     * the tests.
     */
    @Query("select q.id from Quiz q where q.exitTicket = false")
    List<Long> findAllIds();

    /** The ids of one teacher's tests (templates too): their question bank, without loading the tests. */
    @Query("select q.id from Quiz q where q.teacherId = :teacherId and q.exitTicket = false")
    List<Long> findIdsByTeacherId(@Param("teacherId") Long teacherId);

    /**
     * The ids of the published tests and of the templates of one owner (null = those nobody owns) that are not
     * themselves an EN simulation's paper (V120): the simulation's question bank. Never a draft: its questions are not
     * checked yet. A template is never published, and is where a teacher keeps questions ready without giving them.
     */
    @Query("select q.id from Quiz q where (q.teacherId = :teacherId or (:teacherId is null and q.teacherId is null))"
            + " and (q.template = true or q.status = ro.mathlms.quiz.QuizStatus.PUBLISHED)"
            + " and q.simulation = false and q.exitTicket = false")
    List<Long> findSimulationBankIds(@Param("teacherId") Long teacherId);

    boolean existsByTeacherIdAndTemplateTrueAndTitle(Long teacherId, String title);

    /** A teacher's own tests (the list a TEACHER who is not an ADMIN sees), without loading everyone else's. */
    @EntityGraph(attributePaths = "schoolClass")
    List<Quiz> findByTeacherId(Long teacherId);

    /**
     * 7.5: may this teacher read the test - they wrote it, it belongs to or was given to a class they own or co-teach,
     * or its author shared it with the teacher's school.
     */
    @Query(value = """
            select exists (
              select 1 from quizzes q
               where q.id = :quizId
                 and (q.teacher_id = :teacherId
                      or exists (select 1 from school_classes c
                                  where (c.id = q.school_class_id
                                         or c.id in (select a.school_class_id from assignments a where a.quiz_id = q.id))
                                    and (c.teacher_id = :teacherId
                                         or exists (select 1 from class_teachers ct
                                                     where ct.school_class_id = c.id and ct.teacher_id = :teacherId)))
                      or (q.shared_with_school and exists (
                            select 1 from users a join users me on me.id = :teacherId
                             where a.id = q.teacher_id and a.school_id is not null and a.school_id = me.school_id))))
            """, nativeQuery = true)
    boolean teacherMayRead(@Param("quizId") Long quizId, @Param("teacherId") Long teacherId);

    /** 7.5: the tests a teacher may see (theirs and their classes'), by id. */
    @EntityGraph(attributePaths = "schoolClass")
    List<Quiz> findByIdInOrderByIdAsc(java.util.Collection<Long> ids);

    /** „Test asemănător” (V85): the tests made from this graded paper, oldest first. */
    List<Quiz> findByFollowUpOfAttemptIdOrderByIdAsc(Long attemptId);

    /**
     * Locks the test's row until the transaction ends. Inserting an attempt takes a FOR KEY SHARE lock on the same row
     * (its foreign key), and FOR UPDATE conflicts with it, so the two wait for each other: "nobody took it yet, change
     * the options" cannot interleave with a student starting it. Native on purpose: the JPA PESSIMISTIC_WRITE may become
     * FOR NO KEY UPDATE, which does not conflict with FOR KEY SHARE.
     */
    @Query(nativeQuery = true, value = "select q.id from quizzes q where q.id = :id for update")
    Optional<Long> lockForEdit(@Param("id") Long id);

    List<Quiz> findByStatusOrderByTitle(QuizStatus status);

    /** Attempts of any mode (test or practice): each one holds a student's answers. */
    @Query("select count(a) from QuizAttempt a where a.quiz.id = :quizId")
    long countAttempts(@Param("quizId") Long quizId);

    /** Attempts handed in (a test waiting for or past grading, or a finished practice): answers that count. */
    @Query("select count(a) from QuizAttempt a where a.quiz.id = :quizId"
            + " and a.status <> ro.mathlms.quiz.QuizAttemptStatus.IN_PROGRESS")
    long countHandedInAttempts(@Param("quizId") Long quizId);

    /** Students writing this quiz now, as a test or a practice: once it is unpublished, whoever leaves cannot come back. */
    @Query("select count(distinct a.student.id) from QuizAttempt a where a.quiz.id = :quizId"
            + " and a.status = ro.mathlms.quiz.QuizAttemptStatus.IN_PROGRESS")
    long countStudentsWriting(@Param("quizId") Long quizId);

    /** How many classes have this quiz as homework. */
    @Query("select count(a) from Assignment a where a.quiz.id = :quizId")
    long countHomeworkClasses(@Param("quizId") Long quizId);

    /**
     * When each quiz was last given as homework to this student in one of these classes (not an empty list, see below):
     * whole-class homework, or catch-up homework they were chosen for - never one given to other students of the class.
     */
    @Query("select new ro.mathlms.quiz.HomeworkGiven(a.quiz.id, max(coalesce(a.availableFrom, a.createdAt)))"
            + " from Assignment a where a.schoolClass.id in :classIds"
            + " and (a.catchUp = false or :studentId member of a.studentIds)"
            + " and coalesce(a.availableFrom, a.createdAt) <= :now group by a.quiz.id")
    List<HomeworkGiven> findHomeworkGiven(@Param("classIds") Collection<Long> classIds,
                                          @Param("studentId") Long studentId, @Param("now") Instant now);

    /**
     * Tests still hidden by the homework they were published for (V66): published together with a homework scheduled
     * for later, so no student - in any class, or in none - sees them before that release. A student who already got
     * the test by a homework released earlier keeps it ({@link #findHomeworkGiven}); see QuizAttemptService.
     */
    @Query("select distinct a.quiz.id from Assignment a where a.hidesQuiz = true and a.availableFrom > :now")
    List<Long> findQuizIdsHiddenUntilRelease(@Param("now") Instant now);

    /** 7.2: the tests made for another student's differentiated homework - theirs alone (V105). */
    @Query(nativeQuery = true, value = "select quiz_id from assignment_student_quizzes where student_id <> :studentId")
    List<Long> findOthersPersonalQuizIds(@Param("studentId") Long studentId);

    /** 7.2: whether this test was made for another student's differentiated homework. */
    @Query(nativeQuery = true, value = "select exists (select 1 from assignment_student_quizzes"
            + " where quiz_id = :quizId and student_id <> :studentId)")
    boolean isPersonalQuizOfAnother(@Param("quizId") Long quizId, @Param("studentId") Long studentId);

    /**
     * Classes this quiz is homework for, other than {@code classId}: moving the quiz there would strand them. Not the
     * ones in the archive, whose students no longer open it anyway.
     */
    @Query("select a.schoolClass.name from Assignment a where a.quiz.id = :quizId and a.schoolClass.id <> :classId"
            + " and a.schoolClass.archivedAt is null order by a.schoolClass.name")
    List<String> findAssignedClassNamesOtherThan(@Param("quizId") Long quizId, @Param("classId") Long classId);

    /** Published quizzes open to every student (not assigned to any class). */
    @EntityGraph(attributePaths = "schoolClass")
    List<Quiz> findByStatusAndSchoolClassIsNullOrderByTitle(QuizStatus status);

    /**
     * Published quizzes a student of {@code classIds} may take: those for everyone plus those
     * assigned to one of these classes. {@code classIds} must not be empty (an empty IN list is
     * not portable) — callers use the "for everyone" query for a student without classes.
     */
    @EntityGraph(attributePaths = "schoolClass")
    @Query("select q from Quiz q where q.status = :status"
            + " and (q.schoolClass is null or q.schoolClass.id in :classIds) order by q.title")
    List<Quiz> findVisibleToClasses(@Param("status") QuizStatus status,
                                    @Param("classIds") Collection<Long> classIds);

    /**
     * One row per quiz for the teacher's list: its questions, the papers handed in, the mean 1–10 grade of its students -
     * each counted once, with their highest grade - (practice has no grade; a test worth no points is skipped) and the
     * homework deadline - the next one still to come, else the last one that passed.
     */
    @Query(nativeQuery = true, value = SUMMARIES)
    List<QuizListRow> listSummaries();

    /** {@link #listSummaries} for these tests only (a teacher's own), filtered in the query. */
    @Query(nativeQuery = true, value = SUMMARIES + " where q.id in (:quizIds)")
    List<QuizListRow> listSummariesOf(@Param("quizIds") Collection<Long> quizIds);

    String SUMMARIES = """
            select q.id as quizId,
                   (select count(*) from quiz_items i where i.quiz_id = q.id and i.deleted_at is null) as questions,
                   (select count(*) from quiz_attempts a
                     where a.quiz_id = q.id and a.mode = 'TEST' and a.status <> 'IN_PROGRESS') as papers,
                   (select avg(1 + 9.0 * best.score
                               / nullif((select sum(i.points) from quiz_items i where i.quiz_id = q.id and i.deleted_at is null), 0))
                      from (select max(a.score) as score
                              from quiz_attempts a
                             where a.quiz_id = q.id and a.mode = 'TEST' and a.status = 'GRADED' and a.score is not null
                             group by a.student_id) best) as average,
                   (select coalesce(min(h.due_at) filter (where h.due_at >= now()), max(h.due_at))
                      from assignments h where h.quiz_id = q.id) as dueAt
              from quizzes q""";

    interface QuizListRow {
        Long getQuizId();

        Long getQuestions();

        Long getPapers();

        /** Null until a paper is graded. */
        Double getAverage();

        /** Null when the quiz is not homework. */
        Instant getDueAt();
    }
}
