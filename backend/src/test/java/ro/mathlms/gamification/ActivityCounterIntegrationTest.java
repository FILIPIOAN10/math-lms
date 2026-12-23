package ro.mathlms.gamification;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.quiz.AttemptMode;
import ro.mathlms.quiz.ItemResponse;
import ro.mathlms.quiz.ItemResponseRepository;
import ro.mathlms.quiz.Quiz;
import ro.mathlms.quiz.QuizAttempt;
import ro.mathlms.quiz.QuizAttemptRepository;
import ro.mathlms.quiz.QuizItem;
import ro.mathlms.quiz.QuizItemRepository;
import ro.mathlms.quiz.QuizItemType;
import ro.mathlms.quiz.QuizRepository;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/** What the leaderboard and the weekly digest count, read on real Postgres: review answers and handed-in tests. */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
class ActivityCounterIntegrationTest {

    private static final Instant FROM = Instant.parse("2026-12-14T00:00:00Z");
    private static final Instant TO = Instant.parse("2026-12-21T00:00:00Z");

    @Autowired private ActivityCounter counter;
    @Autowired private UserRepository userRepository;
    @Autowired private QuizRepository quizRepository;
    @Autowired private QuizItemRepository itemRepository;
    @Autowired private QuizAttemptRepository attemptRepository;
    @Autowired private ItemResponseRepository responseRepository;
    @Autowired private JdbcTemplate jdbc;

    private String stamp;
    private Quiz quiz;
    private List<QuizItem> items;

    @BeforeEach
    void setUp() {
        stamp = String.valueOf(System.nanoTime());
        quiz = quizRepository.save(new Quiz("Activitate " + stamp, null));
        items = List.of(
                itemRepository.save(new QuizItem(quiz, 0, QuizItemType.OPEN, "a", 1, null)),
                itemRepository.save(new QuizItem(quiz, 1, QuizItemType.OPEN, "b", 1, null)),
                itemRepository.save(new QuizItem(quiz, 2, QuizItemType.OPEN, "c", 1, null)));
    }

    private User student(String name) {
        return userRepository.save(new User(name + "-" + stamp + "@scoala.ro", name, Role.STUDENT));
    }

    private void review(User who, Instant at) {
        jdbc.update("INSERT INTO review_answers (student_id, item_id, correct, answered_at) VALUES (?, ?, true, ?)",
                who.getId(), items.get(0).getId(), Timestamp.from(at));
    }

    private void problem(User who, Instant given, Instant finished) {
        jdbc.update("""
                INSERT INTO daily_problems (student_id, item_id, chapter_id, again, given_at, result, answered_at)
                VALUES (?, ?, (SELECT min(id) FROM en_chapters), false, ?, ?, ?)""", who.getId(), items.get(0).getId(),
                Timestamp.from(given), finished == null ? null : "PARTIAL", finished == null ? null : Timestamp.from(finished));
    }

    /** A test with `answers` answers, started and handed in at the given moments (null = still open). */
    private void test(User who, int answers, Instant started, Instant submitted) {
        QuizAttempt attempt = attemptRepository.save(new QuizAttempt(quiz, who, started, AttemptMode.TEST));
        for (int i = 0; i < answers; i++) {
            responseRepository.save(new ItemResponse(attempt, items.get(i)));
        }
        jdbc.update("UPDATE quiz_attempts SET started_at = ?, submitted_at = ?, status = ? WHERE id = ?",
                Timestamp.from(started), submitted == null ? null : Timestamp.from(submitted),
                submitted == null ? "IN_PROGRESS" : "SUBMITTED", attempt.getId());
    }

    @Test
    void countsReviewAnswersAndTheAnswersOfTestsHandedInInsideThePeriod() {
        User ana = student("ana");
        review(ana, FROM);                                   // the start is included
        review(ana, Instant.parse("2026-12-16T10:00:00Z"));
        review(ana, TO);                                     // the end is not
        review(ana, Instant.parse("2026-12-13T23:59:59Z"));  // before
        test(ana, 3, Instant.parse("2026-12-15T09:00:00Z"), Instant.parse("2026-12-15T09:20:00Z"));
        test(ana, 2, Instant.parse("2026-12-20T09:00:00Z"), null); // still open: not counted

        assertThat(counter.questions(List.of(ana.getId()), FROM, TO)).isEqualTo(Map.of(ana.getId(), 5));
    }

    @Test
    void aStudentWithNothingIsMissingAndNoStudentsIsAnEmptyMap() {
        User ana = student("ana");
        User idle = student("idle");
        review(ana, Instant.parse("2026-12-16T10:00:00Z"));

        assertThat(counter.questions(List.of(ana.getId(), idle.getId()), FROM, TO)).containsOnlyKeys(ana.getId());
        assertThat(counter.questions(List.of(), FROM, TO)).isEmpty();
        assertThat(counter.minutes(List.of(), FROM, TO)).isEmpty();
    }

    @Test
    void minutesAreAMinutePerReviewPlusEachTestsTimeCappedAtTwoHoursAndAtLeastOne() {
        User ana = student("ana");
        review(ana, Instant.parse("2026-12-16T10:00:00Z"));
        review(ana, Instant.parse("2026-12-16T10:01:00Z"));
        test(ana, 1, Instant.parse("2026-12-15T09:00:00Z"), Instant.parse("2026-12-15T09:25:00Z"));  // 25
        test(ana, 1, Instant.parse("2026-12-15T20:00:00Z"), Instant.parse("2026-12-16T08:00:00Z"));  // a night: 120
        test(ana, 1, Instant.parse("2026-12-17T09:00:00Z"), Instant.parse("2026-12-17T09:00:10Z"));  // 10 s: 1

        assertThat(counter.minutes(List.of(ana.getId()), FROM, TO)).isEqualTo(Map.of(ana.getId(), 2 + 25 + 120 + 1));
    }

    @Test
    void aFinishedProblemaZileiIsOneQuestionAndTenMinutes() {
        User ana = student("ana");
        review(ana, Instant.parse("2026-12-16T10:00:00Z"));
        problem(ana, Instant.parse("2026-12-15T10:00:00Z"), Instant.parse("2026-12-16T10:20:00Z"));
        problem(ana, Instant.parse("2026-12-13T10:00:00Z"), Instant.parse("2026-12-13T10:20:00Z")); // before
        problem(ana, Instant.parse("2026-12-17T10:00:00Z"), null); // not finished

        assertThat(counter.questions(List.of(ana.getId()), FROM, TO)).isEqualTo(Map.of(ana.getId(), 2));
        assertThat(counter.minutes(List.of(ana.getId()), FROM, TO)).isEqualTo(Map.of(ana.getId(), 1 + 10));
    }

    @Test
    void eachStudentOnlyTheirOwn() {
        User ana = student("ana");
        User dan = student("dan");
        review(ana, Instant.parse("2026-12-16T10:00:00Z"));
        test(dan, 2, Instant.parse("2026-12-15T09:00:00Z"), Instant.parse("2026-12-15T09:10:00Z"));

        assertThat(counter.questions(List.of(ana.getId(), dan.getId()), FROM, TO))
                .isEqualTo(Map.of(ana.getId(), 1, dan.getId(), 2));
    }
}
