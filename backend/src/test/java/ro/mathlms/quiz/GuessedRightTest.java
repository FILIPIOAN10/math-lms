package ro.mathlms.quiz;

import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import ro.mathlms.quiz.QuizStatsDtos.GuessedRightDto;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;

class GuessedRightTest {

    private final Quiz quiz = new Quiz("Temă", null);
    private final QuizItem item = withId(new QuizItem(quiz, 0, QuizItemType.SINGLE_CHOICE, "1 + 1 =", 5, null), 1L);
    private final QuizOption right = withId(new QuizOption(item, 0, "2", true), 10L);
    private final QuizOption wrong = withId(new QuizOption(item, 1, "3", false), 11L);
    private final List<QuizOption> options = List.of(right, wrong);

    private static <T> T withId(T entity, long id) {
        ReflectionTestUtils.setField(entity, "id", id);
        return entity;
    }

    /** One student per entry, all of whom chose the right option, each with how sure they said they were. */
    private Optional<GuessedRightDto> rightAnswersSaid(Confidence... said) {
        List<OptionChoice> choices = new ArrayList<>();
        long attemptId = 100;
        for (Confidence confidence : said) {
            choices.add(new OptionChoice(attemptId++, item.getId(), right.getId(), true, confidence));
        }
        return GuessedRight.find(options, choices);
    }

    @Test
    void mostOfTheRightAnswersGuessedIsAWarning() {
        assertThat(rightAnswersSaid(Confidence.GUESS, Confidence.GUESS, Confidence.GUESS, Confidence.SURE))
                .contains(new GuessedRightDto(3, 4));
    }

    @Test
    void halfIsNotMost() {
        assertThat(rightAnswersSaid(Confidence.GUESS, Confidence.GUESS, Confidence.THINK, Confidence.SURE)).isEmpty();
    }

    @Test
    void tooFewSaidHowSureToTellAnything() {
        assertThat(rightAnswersSaid(Confidence.GUESS, Confidence.GUESS, Confidence.GUESS)).isEmpty();
    }

    @Test
    void onlyTheStudentsWhoSaidHowSureCount() {
        Confidence[] said = Arrays.copyOf(new Confidence[] {
                Confidence.GUESS, Confidence.GUESS, Confidence.GUESS, Confidence.THINK}, 10); // 6 said nothing

        assertThat(rightAnswersSaid(said)).contains(new GuessedRightDto(3, 4));
    }

    @Test
    void wrongAnswersGuessedAreNoWarning() {
        List<OptionChoice> choices = new ArrayList<>();
        for (long attemptId = 100; attemptId < 106; attemptId++) {
            choices.add(new OptionChoice(attemptId, item.getId(), wrong.getId(), false, Confidence.GUESS));
        }

        assertThat(GuessedRight.find(options, choices)).isEmpty();
    }
}
