package ro.mathlms.quiz;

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
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.fail;

/**
 * "Finalizează" sent twice for one paper (a double click, Enter pressed again while the last points are saved): the
 * first request locks the paper; the second waits for it, then finds the paper graded and is refused. So the student
 * hears about the grade once (bell and push) and the journal has one entry (audit 2026-12-09 M2).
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
    @Autowired private PlatformTransactionManager transactionManager;
    @Autowired private JdbcTemplate jdbc;

    @Test
    void aSecondFinaliseWaitsForTheFirstAndIsRefused() throws Exception {
        String stamp = String.valueOf(System.nanoTime());
        SchoolClass schoolClass = schoolClassRepository.save(new SchoolClass("Clasa " + stamp, null));
        User ana = userRepository.save(new User("ana." + stamp + "@scoala.ro", "Ana Pop", Role.STUDENT));
        enrollmentRepository.save(new Enrollment(ana, schoolClass));
        Quiz test = new Quiz("Lucrare " + stamp, null);
        test.assignToClass(schoolClass);
        test.publish();
        Quiz quiz = quizRepository.save(test);
        QuizItem open = itemRepository.save(new QuizItem(quiz, 1, QuizItemType.OPEN, "Rezolvă", 5, null));
        Long attempt = attemptService.startAttempt(quiz.getId(), ana.getEmail()).attemptId();
        attemptService.submit(attempt, ana.getEmail());
        grading.gradeOpenResponse(attempt, open.getId(), 4, null);

        ExecutorService other = Executors.newSingleThreadExecutor();
        try {
            Future<?> second = new TransactionTemplate(transactionManager).execute(status -> {
                grading.finalizeGrading(attempt); // the first request: its transaction stays open until this block ends
                assertThat(waitingForALock()).isZero(); // whoever waits below is the second request
                Future<?> again = other.submit(() -> grading.finalizeGrading(attempt)); // the second, in its own
                waitUntilDoneOrBlocked(again);
                return again;
            });

            assertThatThrownBy(() -> second.get(10, TimeUnit.SECONDS))
                    .isInstanceOf(ExecutionException.class)
                    .hasCauseInstanceOf(InvalidQuizException.class);
        } finally {
            other.shutdownNow();
        }
        assertThat(jdbc.queryForObject("select count(*) from notifications where user_id = ? and type = 'RESULT_READY'",
                Integer.class, ana.getId())).isEqualTo(1);
        assertThat(jdbc.queryForObject("select count(*) from admin_audit_log where action = 'PAPER_GRADED' and entity_id = ?",
                Integer.class, attempt)).isEqualTo(1);
    }

    /** Until the second request has finished, or waits for a row the first one holds. */
    private void waitUntilDoneOrBlocked(Future<?> again) {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
        while (System.nanoTime() < deadline) {
            if (again.isDone() || waitingForALock() > 0) {
                return;
            }
            try {
                Thread.sleep(20);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                fail("interrupted");
            }
        }
        fail("The second finalise neither finished nor waited for the first one");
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
