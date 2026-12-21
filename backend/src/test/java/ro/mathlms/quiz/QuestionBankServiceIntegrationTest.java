package ro.mathlms.quiz;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.teaching.TeacherScope;
import ro.mathlms.quiz.QuestionBankService.BankItem;
import ro.mathlms.quiz.QuestionBankService.BankPage;
import ro.mathlms.quiz.QuestionBankService.Difficulty;
import ro.mathlms.quiz.QuestionBankService.Filter;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * The bank's edges on real Postgres, the service called directly with the teacher's scope given: where each difficulty
 * starts (10 answers, 75 % and 40 %), "maxSuccess" inclusive, deleted questions left out, paging, and the override's
 * rules. The HTTP side and the main flow are in {@link QuestionBankIntegrationTest}.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
class QuestionBankServiceIntegrationTest {

    @Autowired private UserRepository userRepository;
    @Autowired private QuizRepository quizRepository;
    @Autowired private QuizItemRepository itemRepository;
    @Autowired private QuizAttemptRepository attemptRepository;
    @Autowired private NamedParameterJdbcTemplate named;
    @Autowired private JdbcTemplate jdbc;

    private final TeacherScope scope = mock(TeacherScope.class);
    private QuestionBankService bank;
    private User teacher;
    private String tag;
    private QuizItem easy;      // 76 %
    private QuizItem upperMid;  // 75 %
    private QuizItem lowerMid;  // 40 %
    private QuizItem hard;      // 39 %
    private QuizItem nineOnly;  // 9 answers at 100 %
    private QuizItem gone;      // deleted

    @BeforeEach
    void setUp() {
        long n = System.nanoTime();
        tag = "edge" + n;
        teacher = userRepository.save(new User("edge-" + n + "@scoala.ro", "Prof Edge", Role.TEACHER));
        when(scope.restricted()).thenReturn(true);
        when(scope.currentUserId()).thenReturn(teacher.getId());
        bank = new QuestionBankService(named, scope, itemRepository);

        Quiz quiz = new Quiz("Margini " + n, null);
        quiz.ownedBy(teacher.getId());
        quiz = quizRepository.save(quiz);
        easy = item(quiz, 0);
        upperMid = item(quiz, 1);
        lowerMid = item(quiz, 2);
        hard = item(quiz, 3);
        nineOnly = item(quiz, 4);
        gone = item(quiz, 5);
        User student = userRepository.save(new User("edge-s-" + n + "@scoala.ro", "Elev", Role.STUDENT));
        for (int i = 0; i < 10; i++) {
            QuizAttempt attempt = new QuizAttempt(quiz, student, Instant.now(), AttemptMode.TEST);
            attempt.submit();
            attempt.markGraded(0);
            attempt = attemptRepository.save(attempt);
            award(attempt, easy, 76);
            award(attempt, upperMid, 75);
            award(attempt, lowerMid, 40);
            award(attempt, hard, 39);
            award(attempt, gone, 100);
            if (i < 9) {
                award(attempt, nineOnly, 100);
            }
        }
        jdbc.update("update quiz_items set deleted_at = now() where id = ?", gone.getId());
    }

    private QuizItem item(Quiz quiz, int position) {
        return itemRepository.save(new QuizItem(quiz, position, QuizItemType.OPEN, "Problema " + position + " " + tag,
                100, null));
    }

    private void award(QuizAttempt attempt, QuizItem item, int points) {
        jdbc.update("insert into item_responses (attempt_id, item_id, awarded_points) values (?, ?, ?)",
                attempt.getId(), item.getId(), points);
    }

    private BankPage search(Difficulty difficulty, Integer maxSuccess, int page) {
        return bank.search(new Filter(tag, null, null, difficulty, maxSuccess, false, page));
    }

    private Map<Long, BankItem> byId(BankPage page) {
        return page.items().stream().collect(Collectors.toMap(BankItem::itemId, i -> i));
    }

    @Test
    void theDifficultyStartsAtTenAnswersAndTheRateBoundariesAreExact() {
        Map<Long, BankItem> items = byId(search(null, null, 0));

        assertThat(items).doesNotContainKey(gone.getId());
        assertThat(items.get(easy.getId()).difficulty()).isEqualTo(Difficulty.EASY);
        assertThat(items.get(upperMid.getId()).difficulty()).isEqualTo(Difficulty.MEDIUM);
        assertThat(items.get(lowerMid.getId()).difficulty()).isEqualTo(Difficulty.MEDIUM);
        assertThat(items.get(hard.getId()).difficulty()).isEqualTo(Difficulty.HARD);
        assertThat(items.get(nineOnly.getId()).difficulty()).isEqualTo(Difficulty.NEW);
        assertThat(items.get(nineOnly.getId()).successPercent()).isEqualTo(100); // the rate shows, the label waits
        assertThat(items.get(easy.getId()).answers()).isEqualTo(10);
        assertThat(items.get(easy.getId()).lastAnsweredAt()).isNotNull();
    }

    @Test
    void maxSuccessKeepsTheBoundaryAndTheDifficultyFilterUsesTheComputedValue() {
        assertThat(search(null, 40, 0).items()).extracting(BankItem::itemId)
                .containsExactlyInAnyOrder(lowerMid.getId(), hard.getId());
        assertThat(search(Difficulty.MEDIUM, null, 0).items()).extracting(BankItem::itemId)
                .containsExactly(upperMid.getId(), lowerMid.getId()); // in the test's order
        assertThat(search(Difficulty.NEW, null, 0).items()).extracting(BankItem::itemId).containsExactly(nineOnly.getId());
    }

    @Test
    void pagesHoldTwentyAndANegativePageIsTheFirst() {
        Quiz many = new Quiz("Multe " + tag, null);
        many.ownedBy(teacher.getId());
        many = quizRepository.save(many);
        for (int i = 0; i < 16; i++) {
            item(many, i);
        }
        // 5 live questions above + 16 = 21

        BankPage first = search(null, null, -3);
        BankPage second = search(null, null, 1);

        assertThat(first.total()).isEqualTo(21);
        assertThat(first.page()).isZero();
        assertThat(first.items()).hasSize(QuestionBankService.PAGE_SIZE);
        assertThat(second.items()).hasSize(1);
        assertThat(second.items().getFirst().itemId()).isEqualTo(nineOnly.getId()); // older test last
        assertThat(search(null, null, 2).items()).isEmpty();
    }

    @Test
    void aRestrictedScopeWithoutAUserSeesNothing() {
        when(scope.currentUserId()).thenReturn(null);

        BankPage page = search(null, null, 0);

        assertThat(page.items()).isEmpty();
        assertThat(page.total()).isZero();
    }

    @Test
    void anOverrideWinsUntilClearedAndCannotBeNew() {
        bank.overrideDifficulty(easy.getId(), Difficulty.HARD);
        BankItem overridden = byId(search(null, null, 0)).get(easy.getId());
        assertThat(overridden.difficulty()).isEqualTo(Difficulty.HARD);
        assertThat(overridden.difficultyOverridden()).isTrue();

        bank.overrideDifficulty(easy.getId(), null);
        BankItem back = byId(search(null, null, 0)).get(easy.getId());
        assertThat(back.difficulty()).isEqualTo(Difficulty.EASY);
        assertThat(back.difficultyOverridden()).isFalse();

        assertThatThrownBy(() -> bank.overrideDifficulty(easy.getId(), Difficulty.NEW))
                .isInstanceOf(InvalidQuizException.class);
        assertThatThrownBy(() -> bank.overrideDifficulty(gone.getId(), Difficulty.HARD))
                .isInstanceOf(QuizNotFoundException.class); // deleted: not found
    }

    @Test
    void parsesTheDifficultyLoosely() {
        assertThat(QuestionBankService.parse("  hard ")).isEqualTo(Difficulty.HARD);
        assertThat(QuestionBankService.parse(" ")).isNull();
        assertThat(QuestionBankService.parse(null)).isNull();
        assertThatThrownBy(() -> QuestionBankService.parse("greu")).isInstanceOf(IllegalArgumentException.class);
        assertThat(List.of(Difficulty.values())).hasSize(4);
    }
}
