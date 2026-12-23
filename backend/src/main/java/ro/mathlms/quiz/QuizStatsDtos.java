package ro.mathlms.quiz;

import ro.mathlms.enchapter.LessonLinks;

import java.util.List;

/** Response DTOs of the teacher's quiz statistics page. */
public final class QuizStatsDtos {

    private QuizStatsDtos() {
    }

    /** One bar of the score distribution, e.g. "60–80%" with the number of graded attempts in it. */
    public record BucketDto(String label, int count) {
    }

    /**
     * How many students chose one option of a grilă, and what mistake it stands for ({@code mistake} null = not written).
     * Of those who chose it, {@code rated} said how sure they were (V117, tests with no timer only): {@code sure} said
     * „Știu sigur” and {@code guessed} „Am ghicit”. A wrong option chosen „Știu sigur” is a real misconception.
     */
    public record OptionStatDto(Long id, String letter, String text, boolean correct, int chosen, String mistake,
                                LessonLinks.LessonLinkDto mistakeLesson, // where the explanation is read further
                                int requests, // students waiting for „De ce am greșit?"
                                int rated, int sure, int guessed) {
    }

    /** Most of the right answers were guesses: {@code guessed} of the {@code rated} who chose it and said how sure. */
    public record GuessedRightDto(int guessed, int rated) {
    }

    /** One number students typed, however they wrote it, and how many typed it. */
    public record NumericStatDto(String value, int chosen, boolean correct) {
    }

    /** The marked answer looks wrong: {@code chosen} of the {@code strong} strongest students agree on {@code letter}. */
    public record SuspectDto(String letter, int chosen, int strong) {
    }

    /**
     * How one requirement a), b)... of a problem went over every graded paper, a blank one being 0 points: its average,
     * how many students have all its points and how many have none. {@code partId}, {@code label} and {@code statement}
     * are null for a problem without requirements: its one row is the whole problem.
     */
    public record PartStatDto(Long partId, String label, String statement, int points, double averagePoints,
                              int full, int none) {
    }

    /**
     * How one item went. {@code correctRate} (0..1) only for single-choice items — the lowest rate is the
     * hardest question; {@code averagePoints} for every item. Both are null until something is graded.
     * {@code options} are empty for an open item, {@code suspect} null unless the answer key needs a second look,
     * {@code guessedRight} null unless the right answers were mostly guesses (the correct rate then says too much).
     * {@code parts} say where a problem lost its points; empty for the other types and until something is graded.
     */
    public record ItemStatDto(Long itemId, int position, QuizItemType type, String statement, int points,
                              Double correctRate, Double averagePoints, String section,
                              List<OptionStatDto> options, SuspectDto suspect,
                              String numericAnswer, List<NumericStatDto> numbers,
                              GuessedRightDto guessedRight, List<PartStatDto> parts) {
        public ItemStatDto {
            options = options == null ? List.of() : options; // a value cached before these existed has none
            numbers = numbers == null ? List.of() : numbers;
            parts = parts == null ? List.of() : parts;
        }
    }

    public record QuizStatsDto(Long quizId, String title, int gradedAttempts, int maxScore,
                               Double averageScore, Integer averagePercent,
                               List<BucketDto> distribution, List<ItemStatDto> items) {
    }
}
