package ro.mathlms.misconception;

import org.junit.jupiter.api.Test;
import ro.mathlms.misconception.MisconceptionInsightService.Tally;
import ro.mathlms.quiz.Confidence;

import java.time.Instant;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class TallyTest {

    private static final Instant MONDAY = Instant.parse("2026-12-07T10:00:00Z");
    private static final Instant TUESDAY = MONDAY.plusSeconds(86_400);
    private static final Instant FRIDAY = MONDAY.plusSeconds(4 * 86_400);

    private static MisconceptionHit wrong(long student, long quiz, Instant at, Confidence confidence) {
        return new MisconceptionHit(student, 9L, quiz, at, true, confidence);
    }

    private static MisconceptionHit right(long student, Instant at) {
        return new MisconceptionHit(student, 9L, 50L, at, false, null);
    }

    @Test
    void countsTimesTestsAndHowManyWereSaidSure() {
        Tally tally = Tally.of(List.of(wrong(1, 10, MONDAY, Confidence.SURE), wrong(1, 10, TUESDAY, null),
                wrong(1, 11, FRIDAY, Confidence.GUESS)));

        assertThat(tally.times()).isEqualTo(3);
        assertThat(tally.tests()).isEqualTo(2);
        assertThat(tally.sure()).isEqualTo(1);
        assertThat(tally.lastAt()).isEqualTo(FRIDAY);
        assertThat(tally.rightSince()).isFalse();
    }

    @Test
    void aRightAnswerAfterTheLastMistakeFixesIt() {
        assertThat(Tally.of(List.of(wrong(1, 10, MONDAY, null), right(1, TUESDAY))).rightSince()).isTrue();
    }

    @Test
    void aRightAnswerBeforeTheLastMistakeDoesNot() {
        assertThat(Tally.of(List.of(right(1, MONDAY), wrong(1, 10, TUESDAY, null))).rightSince()).isFalse();
    }

    @Test
    void onlyAnotherStudentsRightAnswerDoesNot() {
        Tally tally = Tally.of(List.of(wrong(1, 10, MONDAY, null), right(2, TUESDAY)));

        assertThat(tally.rightSince()).isFalse();
    }

    @Test
    void onlyRightAnswersAreNoMistake() {
        assertThat(Tally.of(List.of(right(1, MONDAY))).times()).isZero();
    }
}
