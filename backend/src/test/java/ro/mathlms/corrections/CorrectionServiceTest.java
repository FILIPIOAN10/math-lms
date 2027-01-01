package ro.mathlms.corrections;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.content.Enrollment;
import ro.mathlms.content.EnrollmentRepository;
import ro.mathlms.content.SchoolClass;
import ro.mathlms.content.SchoolClassRepository;
import ro.mathlms.corrections.CorrectionDtos.CorrectionItemDto;
import ro.mathlms.corrections.CorrectionDtos.CorrectionRequest;
import ro.mathlms.corrections.CorrectionDtos.CorrectionResultDto;
import ro.mathlms.gradebook.ClassGradebookService;
import ro.mathlms.quiz.AnswerKeyCorrection;
import ro.mathlms.quiz.AttemptMode;
import ro.mathlms.quiz.InvalidQuizException;
import ro.mathlms.quiz.Quiz;
import ro.mathlms.quiz.QuizAttemptRepository;
import ro.mathlms.quiz.QuizAttemptService;
import ro.mathlms.quiz.QuizItem;
import ro.mathlms.quiz.QuizItemRepository;
import ro.mathlms.quiz.QuizItemType;
import ro.mathlms.quiz.QuizNotFoundException;
import ro.mathlms.quiz.QuizOption;
import ro.mathlms.quiz.QuizOptionRepository;
import ro.mathlms.quiz.QuizRepository;
import ro.mathlms.quiz.StudentQuizDtos.AttemptResultViewDto;
import ro.mathlms.quiz.StudentQuizDtos.ItemResultDto;
import ro.mathlms.quiz.WhyWrongService;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.math.BigDecimal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** „Corectează-ți greșelile" on real Postgres: one try, half of the points, the grade never moves, nothing leaks before. */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(properties = {"app.quiz.expiry-job.initial-delay-ms=3600000", "app.quiz.expiry-job.interval-ms=3600000"})
class CorrectionServiceTest {

    @Autowired private CorrectionService corrections;
    @Autowired private UserRepository userRepository;
    @Autowired private QuizRepository quizRepository;
    @Autowired private QuizItemRepository itemRepository;
    @Autowired private QuizOptionRepository optionRepository;
    @Autowired private QuizAttemptRepository attemptRepository;
    @Autowired private QuizAttemptService attemptService;
    @Autowired private SchoolClassRepository classRepository;
    @Autowired private EnrollmentRepository enrollmentRepository;
    @Autowired private ClassGradebookService gradebook;
    @Autowired private WhyWrongService whyWrong;
    @Autowired private AnswerKeyCorrection keyCorrection;

    private User ana;
    private SchoolClass schoolClass;
    private Quiz quiz;
    private QuizItem right;
    private QuizItem wrong;
    private QuizItem number;
    private QuizItem blank;

    @BeforeEach
    void setUp() {
        String stamp = String.valueOf(System.nanoTime());
        ana = userRepository.save(new User("ana.c" + stamp + "@scoala.ro", "Ana", Role.STUDENT));
        schoolClass = classRepository.save(new SchoolClass("Clasa " + stamp, null));
        enrollmentRepository.save(new Enrollment(ana, schoolClass));
        test(1);
    }

    private void test(int attempts) {
        quiz = new Quiz("Fracții", null);
        quiz.assignToClass(schoolClass);
        quiz.limitAttempts(attempts);
        quiz.allowCorrections(true);
        quiz.publish();
        quiz = quizRepository.save(quiz);
        right = grila(0);
        wrong = grila(1);
        number = new QuizItem(quiz, 2, QuizItemType.NUMERIC, "Cât face 1/2?", 4, "Jumătate.");
        number.expectNumber("0,5");
        number = itemRepository.save(number);
        blank = grila(3);
    }

    private QuizItem grila(int position) {
        QuizItem item = itemRepository.save(new QuizItem(quiz, position, QuizItemType.SINGLE_CHOICE, "Cât face 2+2?", 5, "E 4."));
        optionRepository.save(new QuizOption(item, 0, "4", true));
        optionRepository.save(new QuizOption(item, 1, "5", false));
        return item;
    }

    private Long option(QuizItem item, boolean correct) {
        return optionRepository.findByItemIdOrderByPosition(item.getId()).stream()
                .filter(o -> o.isCorrect() == correct).findFirst().orElseThrow().getId();
    }

    /** 5 of 19 points: the first grilă right, the second and the number wrong, the last left blank. */
    private Long handIn() {
        Long attempt = attemptService.startAttempt(quiz.getId(), ana.getEmail(), AttemptMode.TEST).attemptId();
        attemptService.saveResponse(attempt, right.getId(), option(right, true), ana.getEmail());
        attemptService.saveResponse(attempt, wrong.getId(), option(wrong, false), ana.getEmail());
        attemptService.saveNumericResponse(attempt, number.getId(), "2", null, null, ana.getEmail());
        attemptService.submit(attempt, ana.getEmail());
        return attempt;
    }

    private CorrectionResultDto correct(Long attempt, QuizItem item, Long optionId, String value) {
        return corrections.correct(attempt, item.getId(), new CorrectionRequest(optionId, value), ana.getEmail());
    }

    private AttemptResultViewDto result(Long attempt) {
        return attemptService.getResult(attempt, ana.getEmail());
    }

    private ItemResultDto item(Long attempt, QuizItem item) {
        return result(attempt).items().stream().filter(i -> i.itemId().equals(item.getId())).findFirst().orElseThrow();
    }

    private int score(Long attempt) {
        return attemptRepository.findById(attempt).orElseThrow().getScore();
    }

    @Test
    void aRightAnswerEarnsHalfOfThePointsLostRoundedDownAndTheGradeStays() {
        Long attempt = handIn();
        assertThat(corrections.open(attempt, ana.getEmail()).items()).extracting(CorrectionItemDto::itemId, CorrectionItemDto::worth)
                .containsExactly(org.assertj.core.groups.Tuple.tuple(wrong.getId(), 2),
                        org.assertj.core.groups.Tuple.tuple(number.getId(), 2),
                        org.assertj.core.groups.Tuple.tuple(blank.getId(), 2));

        CorrectionResultDto first = correct(attempt, wrong, option(wrong, true), null);
        assertThat(first.correct()).isTrue();
        assertThat(first.points()).isEqualTo(2);
        assertThat(first.left()).isEqualTo(2);
        assertThat(correct(attempt, number, null, "1/2").points()).isEqualTo(2);
        CorrectionResultDto last = correct(attempt, blank, option(blank, false), null);
        assertThat(last.correct()).isFalse();
        assertThat(last.points()).isZero();
        assertThat(last.correctOptionId()).isEqualTo(option(blank, true));

        assertThat(score(attempt)).isEqualTo(5);
        assertThat(result(attempt).finalScore()).isEqualTo(5);
        assertThat(result(attempt).correctedScore()).isEqualTo(9);
        assertThat(result(attempt).correctionsLeft()).isZero();
        assertThat(item(attempt, wrong).awardedPoints()).isZero();
        assertThat(item(attempt, wrong).correctedPoints()).isEqualTo(2);
        ClassGradebookService.StudentRow row = gradebook.forClass(schoolClass.getId()).students().getFirst();
        assertThat(row.grades()).containsExactly(new BigDecimal("3.37"));
        assertThat(row.corrected()).containsExactly(new BigDecimal("5.26"));
    }

    @Test
    void thereIsOneTryAndASlipOfTheFingerDoesNotSpendIt() {
        Long attempt = handIn();
        assertThatThrownBy(() -> correct(attempt, number, null, "abc")).isInstanceOf(InvalidQuizException.class);
        assertThatThrownBy(() -> correct(attempt, wrong, option(right, true), null)).isInstanceOf(InvalidQuizException.class);

        correct(attempt, wrong, option(wrong, false), null);

        assertThatThrownBy(() -> correct(attempt, wrong, option(wrong, true), null)).isInstanceOf(CorrectionException.class);
        assertThatThrownBy(() -> correct(attempt, right, option(right, true), null)).isInstanceOf(CorrectionException.class);
        assertThat(result(attempt).correctedScore()).isNull();
    }

    @Test
    void theAnswerOfAWrongQuestionStaysHiddenUntilItsTry() {
        Long attempt = handIn();
        ItemResultDto before = item(attempt, wrong);
        assertThat(before.correctionOpen()).isTrue();
        assertThat(before.correct()).isFalse();
        assertThat(before.correctOptionText()).isNull();
        assertThat(before.correctOptionLetter()).isNull();
        assertThat(before.barem()).isNull();
        assertThat(item(attempt, blank).correctOptionText()).isNull();
        assertThat(item(attempt, number).correctOptionText()).isNull();
        assertThat(item(attempt, right).correctOptionText()).isEqualTo("4");
        assertThatThrownBy(() -> whyWrong.ask(attempt, wrong.getId(), ana.getEmail()))
                .isInstanceOf(WhyWrongService.RefusedException.class);

        correct(attempt, wrong, option(wrong, false), null);

        ItemResultDto after = item(attempt, wrong);
        assertThat(after.correctionOpen()).isFalse();
        assertThat(after.correctOptionText()).isEqualTo("4");
        assertThat(after.barem()).isEqualTo("E 4.");
        assertThat(item(attempt, blank).correctOptionText()).isNull();
    }

    @Test
    void nothingToCorrectWhileANewAttemptIsOpenAndThenOnlyOnThePaperThatCounts() {
        test(2);
        Long first = handIn();
        assertThat(corrections.open(first, ana.getEmail()).items()).hasSize(3);

        Long second = attemptService.startAttempt(quiz.getId(), ana.getEmail(), AttemptMode.TEST).attemptId();
        assertThat(corrections.open(first, ana.getEmail()).items()).isEmpty();
        assertThatThrownBy(() -> correct(first, wrong, option(wrong, true), null)).isInstanceOf(CorrectionException.class);
        attemptService.submit(second, ana.getEmail()); // 0 points: the first one counts

        assertThat(corrections.open(first, ana.getEmail()).items()).hasSize(3);
        assertThat(corrections.open(second, ana.getEmail()).items()).isEmpty();
        assertThat(item(second, wrong).correctOptionText()).as("the other paper does not give it away").isNull();
        assertThat(item(second, right).correctOptionText()).isEqualTo("4");
    }

    @Test
    void withoutTheSwitchOrOpenForPracticeThereIsNothingToCorrect() {
        Long attempt = handIn();
        quiz.allowPractice(true);
        quizRepository.save(quiz);
        assertThat(corrections.open(attempt, ana.getEmail()).items()).isEmpty();
        assertThat(item(attempt, wrong).correctOptionText()).isEqualTo("4");

        quiz.allowPractice(false);
        quiz.allowCorrections(false);
        quizRepository.save(quiz);
        assertThat(corrections.open(attempt, ana.getEmail()).items()).isEmpty();
        assertThat(item(attempt, wrong).correctionOpen()).isFalse();
    }

    @Test
    void anotherStudentsPaperIsNotFound() {
        Long attempt = handIn();
        assertThatThrownBy(() -> corrections.open(attempt, "altul@scoala.ro")).isInstanceOf(QuizNotFoundException.class);
        assertThatThrownBy(() -> corrections.correct(attempt, wrong.getId(), new CorrectionRequest(1L, null), "altul@scoala.ro"))
                .isInstanceOf(QuizNotFoundException.class);
    }

    @Test
    void aChangedAnswerKeyDropsWhatIsNoLongerACorrection() {
        Long attempt = handIn();
        correct(attempt, wrong, option(wrong, true), null);
        assertThat(result(attempt).correctedScore()).isEqualTo(7);

        keyCorrection.correct(wrong.getId(), option(wrong, false)); // the student's first answer was right after all

        assertThat(score(attempt)).isEqualTo(10);
        assertThat(result(attempt).correctedScore()).isNull();
        assertThat(item(attempt, wrong).correctedPoints()).isNull();
    }
}
