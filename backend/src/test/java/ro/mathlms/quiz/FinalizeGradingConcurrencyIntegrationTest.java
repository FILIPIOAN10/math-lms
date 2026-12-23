package ro.mathlms.quiz;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.content.Enrollment;
import ro.mathlms.content.EnrollmentRepository;
import ro.mathlms.content.SchoolClass;
import ro.mathlms.content.SchoolClassRepository;
import ro.mathlms.simulation.EnSimulationService;
import ro.mathlms.simulation.SimulationDtos.SelfGradeRequest;
import ro.mathlms.simulation.SimulationException;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.fail;

/**
 * Two requests for one paper at the same moment: whoever changes a paper locks it first, so the second waits for the
 * first and then sees what it did.
 *
 * <p>"Finalizează" sent twice (a double click, Enter pressed again while the last points are saved): the second finds the
 * paper graded and is refused, so the student hears about the grade once (bell and push) and the journal has one entry
 * (audit 2026-12-09 M2). Points, comments, a grade taken back and a corrected answer key follow the same rule: before
 * 2026-12-23 one of the two was silently undone.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(properties = {"app.quiz.expiry-job.initial-delay-ms=3600000", "app.quiz.expiry-job.interval-ms=3600000"})
class FinalizeGradingConcurrencyIntegrationTest {

    @Autowired private UserRepository userRepository;
    @Autowired private QuizRepository quizRepository;
    @Autowired private QuizItemRepository itemRepository;
    @Autowired private SchoolClassRepository schoolClassRepository;
    @Autowired private EnrollmentRepository enrollmentRepository;
    @Autowired private QuizAttemptService attemptService;
    @Autowired private AttemptGradingService grading;
    @Autowired private AnswerKeyCorrection correction;
    @Autowired private EnSimulationService simulations;
    @Autowired private QuizItemPartRepository partRepository;
    @Autowired private QuizOptionRepository optionRepository;
    @Autowired private QuizAttemptRepository attemptRepository;
    @Autowired private PlatformTransactionManager transactionManager;
    @Autowired private JdbcTemplate jdbc;

    /** Where the second request runs, in a transaction of its own. */
    private final ExecutorService other = Executors.newSingleThreadExecutor();

    private User ana;
    private QuizItem open;
    private QuizItem problem;
    private QuizItemPart requirement;
    private Long attempt;

    /** Ana's paper, handed in: 4 of 5 points given for a question, 2 of 3 for a problem's requirement a). */
    @BeforeEach
    void aPaperReadyToBeFinalised() {
        String stamp = String.valueOf(System.nanoTime());
        SchoolClass schoolClass = schoolClassRepository.save(new SchoolClass("Clasa " + stamp, null));
        ana = userRepository.save(new User("ana." + stamp + "@scoala.ro", "Ana Pop", Role.STUDENT));
        enrollmentRepository.save(new Enrollment(ana, schoolClass));
        Quiz test = new Quiz("Lucrare " + stamp, null);
        test.assignToClass(schoolClass);
        test.publish();
        Quiz quiz = quizRepository.save(test);
        open = itemRepository.save(new QuizItem(quiz, 1, QuizItemType.OPEN, "Rezolvă", 5, null));
        problem = itemRepository.save(new QuizItem(quiz, 2, QuizItemType.OPEN, "Se dă triunghiul ABC.", 3, null));
        requirement = partRepository.save(new QuizItemPart(problem, 0, "Aria", 3, null));
        attempt = attemptService.startAttempt(quiz.getId(), ana.getEmail()).attemptId();
        attemptService.submit(attempt, ana.getEmail());
        grading.gradeOpenResponse(attempt, open.getId(), 4, null);
        grading.gradeOpenResponseParts(attempt, problem.getId(), Map.of(requirement.getId(), 2), null);
    }

    @AfterEach
    void stopTheOtherThread() {
        other.shutdownNow();
    }

    @Test
    void aSecondFinaliseWaitsForTheFirstAndIsRefused() {
        Future<?> second = overlapping(() -> grading.finalizeGrading(attempt), () -> grading.finalizeGrading(attempt));

        assertRefused(second, InvalidQuizException.class);
        assertThat(jdbc.queryForObject("select count(*) from notifications where user_id = ? and type = 'RESULT_READY'",
                Integer.class, ana.getId())).isEqualTo(1);
        assertThat(timesGraded()).isEqualTo(1);
    }

    @Test
    void pointsSavedWhileThePaperIsFinalisedAreRefusedNotLeftOutOfTheGrade() {
        Future<?> late = overlapping(() -> grading.finalizeGrading(attempt),
                () -> grading.gradeOpenResponse(attempt, open.getId(), 5, null));

        assertRefused(late, InvalidQuizException.class);
        assertTheGradeIsTheSumOfThePoints();
    }

    @Test
    void aRequirementsPointsSavedWhileThePaperIsFinalisedAreRefusedToo() {
        Future<?> late = overlapping(() -> grading.finalizeGrading(attempt),
                () -> grading.gradeOpenResponseParts(attempt, problem.getId(), Map.of(requirement.getId(), 3), null));

        assertRefused(late, InvalidQuizException.class);
        assertTheGradeIsTheSumOfThePoints();
    }

    @Test
    void aCommentSavedWhileTheStudentOpensTheResultIsKeptAndIsNews() throws Exception {
        grading.finalizeGrading(attempt);

        overlapping(() -> attemptService.markResultSeen(attempt, ana.getEmail()),
                () -> grading.commentOnAttempt(attempt, "Foarte bine, atenție la semne!")).get(10, TimeUnit.SECONDS);

        QuizAttempt paper = attemptRepository.findById(attempt).orElseThrow();
        assertThat(paper.getTeacherComment()).isEqualTo("Foarte bine, atenție la semne!");
        assertThat(paper.hasUnseenResult()).isTrue(); // Ana opened the result before the comment was there
    }

    @Test
    void aGradeTakenBackWhileTheStudentOpensTheResultStaysTakenBack() throws Exception {
        grading.finalizeGrading(attempt);

        overlapping(() -> attemptService.markResultSeen(attempt, ana.getEmail()), () -> grading.reopenGrading(attempt))
                .get(10, TimeUnit.SECONDS);

        QuizAttempt paper = attemptRepository.findById(attempt).orElseThrow();
        assertThat(paper.getStatus()).isEqualTo(QuizAttemptStatus.SUBMITTED);
        assertThat(paper.getScore()).isNull();
    }

    /** The second guard, for code that changes a paper without locking it: it writes back only what it changed. */
    @Test
    void aPaperChangedWithoutTheLockKeepsWhatSomeoneElseWroteMeanwhile() {
        grading.finalizeGrading(attempt);

        new TransactionTemplate(transactionManager).executeWithoutResult(status -> {
            QuizAttempt read = attemptRepository.findById(attempt).orElseThrow();
            Future<?> comment = other.submit(() -> grading.commentOnAttempt(attempt, "Foarte bine!"));
            waitUntilDoneOrBlocked(comment);
            read.markResultSeen(Instant.now());
        });

        QuizAttempt paper = attemptRepository.findById(attempt).orElseThrow();
        assertThat(paper.getTeacherComment()).isEqualTo("Foarte bine!");
        assertThat(paper.hasUnseenResult()).isFalse();
    }

    @Test
    void twoAnswerKeysCorrectedAtOnceBothCountInTheGrade() throws Exception {
        Quiz test = new Quiz("Grile " + System.nanoTime(), null);
        test.publish();
        Quiz grile = quizRepository.save(test);
        QuizItem first = itemRepository.save(new QuizItem(grile, 0, QuizItemType.SINGLE_CHOICE, "2 + 2 =", 5, null));
        optionRepository.save(new QuizOption(first, 0, "5", true)); // marked right by mistake
        QuizOption four = optionRepository.save(new QuizOption(first, 1, "4", false));
        QuizItem second = itemRepository.save(new QuizItem(grile, 1, QuizItemType.SINGLE_CHOICE, "3 + 3 =", 3, null));
        optionRepository.save(new QuizOption(second, 0, "7", true)); // and this one
        QuizOption six = optionRepository.save(new QuizOption(second, 1, "6", false));
        Long paper = attemptService.startAttempt(grile.getId(), ana.getEmail()).attemptId();
        attemptService.saveResponse(paper, first.getId(), four.getId(), ana.getEmail());
        attemptService.saveResponse(paper, second.getId(), six.getId(), ana.getEmail());
        attemptService.submit(paper, ana.getEmail());

        overlapping(() -> correction.correct(first.getId(), four.getId()),
                () -> correction.correct(second.getId(), six.getId())).get(10, TimeUnit.SECONDS);

        assertThat(attemptRepository.findById(paper).orElseThrow().getScore()).isEqualTo(8);
    }

    @Test
    void aSelfGradeSentTwiceGradesTheSimulationOnce() {
        jdbc.update("update quiz_attempts set simulation = true where id = ?", attempt);
        SelfGradeRequest points = new SelfGradeRequest(Map.of(open.getId(), 3), Map.of(requirement.getId(), 1));

        Future<?> second = overlapping(() -> simulations.selfGrade(ana.getEmail(), attempt, points),
                () -> simulations.selfGrade(ana.getEmail(), attempt, points));

        assertRefused(second, SimulationException.class);
        assertThat(timesGraded()).isEqualTo(1);
    }

    /**
     * Runs the first request and, before its transaction ends, starts the second on another thread: until that one has
     * finished, or waits for the paper the first one holds. Only then does the first commit.
     */
    private Future<?> overlapping(Runnable first, Runnable second) {
        return new TransactionTemplate(transactionManager).execute(status -> {
            first.run();
            assertThat(waitingForALock()).isZero(); // whoever waits below is the second request
            Future<?> running = other.submit(second);
            waitUntilDoneOrBlocked(running);
            return running;
        });
    }

    private static void assertRefused(Future<?> request, Class<? extends Exception> why) {
        assertThatThrownBy(() -> request.get(10, TimeUnit.SECONDS))
                .isInstanceOf(ExecutionException.class)
                .hasCauseInstanceOf(why);
    }

    private void assertTheGradeIsTheSumOfThePoints() {
        assertThat(attemptRepository.findById(attempt).orElseThrow().getScore()).isEqualTo(jdbc.queryForObject(
                "select sum(awarded_points) from item_responses where attempt_id = ?", Integer.class, attempt));
    }

    private int timesGraded() {
        return jdbc.queryForObject("select count(*) from admin_audit_log where action = 'PAPER_GRADED' and entity_id = ?",
                Integer.class, attempt);
    }

    private void waitUntilDoneOrBlocked(Future<?> second) {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
        while (System.nanoTime() < deadline) {
            if (second.isDone() || waitingForALock() > 0) {
                return;
            }
            try {
                Thread.sleep(20);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                fail("interrupted");
            }
        }
        fail("The second request neither finished nor waited for the first one");
    }

    /**
     * Postgres reads pg_stat_activity once per transaction and this runs inside the first request's, so the snapshot is
     * dropped before each look: otherwise a look taken before the second request waits would be all it ever sees.
     */
    private int waitingForALock() {
        jdbc.execute("select pg_stat_clear_snapshot()");
        return jdbc.queryForObject("""
                select count(*) from pg_stat_activity
                 where datname = current_database() and wait_event_type = 'Lock' and query ilike '%quiz_attempts%'""",
                Integer.class);
    }
}
