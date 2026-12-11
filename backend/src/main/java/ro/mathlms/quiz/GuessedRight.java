package ro.mathlms.quiz;

import ro.mathlms.quiz.QuizStatsDtos.GuessedRightDto;

import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Whether a grilă's right answers were mostly luck: of the students who chose the right option and said how sure they
 * were (V117), more than half said „Am ghicit”. The correct rate then makes the question look better learnt than it
 * is. Only a warning, from the students' own words: nothing is marked differently.
 */
final class GuessedRight {

    /** With fewer students who said how sure they were, a few guesses prove nothing. */
    static final int MIN_RATED = 4;

    private GuessedRight() {
    }

    static Optional<GuessedRightDto> find(List<QuizOption> options, List<OptionChoice> choices) {
        Set<Long> right = options.stream().filter(QuizOption::isCorrect).map(QuizOption::getId).collect(Collectors.toSet());
        List<OptionChoice> rated = choices.stream()
                .filter(c -> right.contains(c.optionId()) && c.confidence() != null)
                .toList();
        long guessed = rated.stream().filter(c -> c.confidence() == Confidence.GUESS).count();
        return rated.size() >= MIN_RATED && guessed * 2 > rated.size()
                ? Optional.of(new GuessedRightDto((int) guessed, rated.size()))
                : Optional.empty();
    }
}
