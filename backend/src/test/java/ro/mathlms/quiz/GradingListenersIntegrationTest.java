package ro.mathlms.quiz;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.quiz.StudentQuizDtos.StartedAttemptDto;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * The listeners told on hand-in ({@link SubmissionListener}) and on grading ({@link GradedListener}) against the real
 * beans: each event leaves its effect (the teacher's bell, the student's bell, the mistake notebook), practice leaves
 * none, and a listener that fails takes the hand-in down with it - they run in the same transaction.
 */
@Import({TestcontainersConfiguration.class, GradingListenersIntegrationTest.FailingListener.class})
@SpringBootTest(properties = {"app.quiz.expiry-job.initial-delay-ms=3600000", "app.quiz.expiry-job.interval-ms=3600000"})
class GradingListenersIntegrationTest {

    /** Fails the grading of any test whose title starts with BOOM, after the real listeners ran. */
    @TestConfiguration
    static class FailingListener {
        @Bean
        GradedListener boomListener() {
            return attempt -> {
                if (attempt.getQuiz().getTitle().startsWith("BOOM")) {
                    throw new IllegalStateException("listener failed");
                }
            };
        }
    }

    @Autowired private UserRepository userRepository;
    @Autowired private QuizRepository quizRepository;
    @Autowired private QuizItemRepository itemRepository;
    @Autowired private QuizOptionRepository optionRepository;
    @Autowired private QuizAttemptRepository attemptRepository;
    @Autowired private QuizAttemptService attemptService;
    @Autowired private JdbcTemplate jdbc;

    private User ana;
    private User prof;

    @BeforeEach
    void setUp() {
        String stamp = String.valueOf(System.nanoTime());
        ana = userRepository.save(new User("ana." + stamp + "@scoala.ro", "Ana Pop", Role.STUDENT));
        prof = userRepository.save(new User("prof." + stamp + "@scoala.ro", "Prof", Role.TEACHER));
    }

    private Quiz test(String title, User owner) {
        Quiz q = new Quiz(title + " " + System.nanoTime(), null);
        if (owner != null) {
            q.ownedBy(owner.getId());
        }
        q.publish();
        return quizRepository.save(q);
    }

    private QuizItem grila(Quiz quiz, int position) {
        QuizItem item = itemRepository.save(new QuizItem(quiz, position, QuizItemType.SINGLE_CHOICE, "2 + 2 = ?", 5, null));
        optionRepository.save(new QuizOption(item, 0, "4", true));
        optionRepository.save(new QuizOption(item, 1, "5", false));
        return item;
    }

    private Long wrongOption(QuizItem item) {
        return optionRepository.findByItemIdOrderByPosition(item.getId()).stream()
                .filter(o -> !o.isCorrect()).findFirst().orElseThrow().getId();
    }

    private Long handIn(Quiz quiz, QuizItem item, AttemptMode mode) {
        StartedAttemptDto attempt = attemptService.startAttempt(quiz.getId(), ana.getEmail(), mode);
        attemptService.saveResponse(attempt.attemptId(), item.getId(), wrongOption(item), ana.getEmail());
        attemptService.submit(attempt.attemptId(), ana.getEmail());
        return attempt.attemptId();
    }

    private long notifications(User who, String type) {
        return jdbc.queryForObject("SELECT count(*) FROM notifications WHERE user_id = ? AND type = ?", Long.class,
                who.getId(), type);
    }

    private long mistakes(QuizItem item) {
        return jdbc.queryForObject("SELECT count(*) FROM mistake_entries WHERE student_id = ? AND item_id = ?", Long.class,
                ana.getId(), item.getId());
    }

    @Test
    void anAutoGradedTestRingsTheStudentFillsTheNotebookAndAsksTheTeacherForNothing() {
        Quiz quiz = test("Grilă", prof);
        QuizItem item = grila(quiz, 0);

        Long attemptId = handIn(quiz, item, AttemptMode.TEST);

        assertThat(attemptRepository.findById(attemptId).orElseThrow().getStatus()).isEqualTo(QuizAttemptStatus.GRADED);
        assertThat(notifications(ana, "RESULT_READY")).isEqualTo(1);
        assertThat(notifications(prof, "SUBMISSION_RECEIVED")).isZero(); // nothing left to grade
        assertThat(mistakes(item)).isEqualTo(1);
    }

    @Test
    void aTestWithAProblemWaitsForTheTeacherAndTheNotebookWaitsForTheGrade() {
        Quiz quiz = test("Cu problemă", prof);
        QuizItem item = grila(quiz, 0);
        itemRepository.save(new QuizItem(quiz, 1, QuizItemType.OPEN, "Problema", 5, null));

        Long attemptId = handIn(quiz, item, AttemptMode.TEST);

        assertThat(attemptRepository.findById(attemptId).orElseThrow().getStatus()).isEqualTo(QuizAttemptStatus.SUBMITTED);
        assertThat(notifications(prof, "SUBMISSION_RECEIVED")).isEqualTo(1);
        assertThat(notifications(ana, "RESULT_READY")).isZero();
        assertThat(mistakes(item)).isZero(); // fed only once the paper is GRADED
    }

    @Test
    void aHandInOnATestWithoutAnOwnerTellsTheAdmins() {
        User admin = userRepository.save(User.registerGoogle("g" + System.nanoTime(),
                "admin." + System.nanoTime() + "@scoala.ro", "Admin", Role.ADMIN)); // ACTIVE at once
        Quiz quiz = test("Fără profesor", null);
        QuizItem item = grila(quiz, 0);
        itemRepository.save(new QuizItem(quiz, 1, QuizItemType.OPEN, "Problema", 5, null));

        handIn(quiz, item, AttemptMode.TEST);

        assertThat(notifications(admin, "SUBMISSION_RECEIVED")).isEqualTo(1);
    }

    @Test
    void practiceLeavesNoBellAndNoNotebookEntry() {
        Quiz quiz = test("Exersare", prof);
        quiz.allowPractice(true);
        quizRepository.save(quiz);
        QuizItem item = grila(quiz, 0);
        itemRepository.save(new QuizItem(quiz, 1, QuizItemType.OPEN, "Problema", 5, null));

        handIn(quiz, item, AttemptMode.PRACTICE);

        assertThat(notifications(prof, "SUBMISSION_RECEIVED")).isZero();
        assertThat(notifications(ana, "RESULT_READY")).isZero();
        assertThat(mistakes(item)).isZero();
    }

    @Test
    void aFailingGradedListenerRollsBackTheGradeAndWhatTheOtherListenersWrote() {
        Quiz quiz = test("BOOM", prof);
        QuizItem item = grila(quiz, 0);
        StartedAttemptDto attempt = attemptService.startAttempt(quiz.getId(), ana.getEmail(), AttemptMode.TEST);
        attemptService.saveResponse(attempt.attemptId(), item.getId(), wrongOption(item), ana.getEmail());

        assertThatThrownBy(() -> attemptService.submit(attempt.attemptId(), ana.getEmail()))
                .hasMessageContaining("listener failed");

        assertThat(attemptRepository.findById(attempt.attemptId()).orElseThrow().getStatus())
                .isEqualTo(QuizAttemptStatus.IN_PROGRESS);
        assertThat(notifications(ana, "RESULT_READY")).isZero();
        assertThat(mistakes(item)).isZero();
    }
}
