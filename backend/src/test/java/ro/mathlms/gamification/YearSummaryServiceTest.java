package ro.mathlms.gamification;

import org.junit.jupiter.api.Test;
import ro.mathlms.gamification.YearSummaryService.Best;
import ro.mathlms.gamification.YearSummaryService.Grown;
import ro.mathlms.mastery.MasteryCalculator.Answer;

import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class YearSummaryServiceTest {

    private static final Instant T0 = Instant.parse("2026-10-01T10:00:00Z");
    private long nextItem = 1;

    /** Answers to new questions of one chapter, one hour apart from {@code hour} on: 1 = right, 0 = wrong. */
    private List<Answer> answers(long chapter, int hour, int... right) {
        List<Answer> list = new ArrayList<>();
        for (int i = 0; i < right.length; i++) {
            list.add(new Answer(1L, nextItem++, chapter, 2, right[i] * 2, T0.plusSeconds(3600L * (hour + i))));
        }
        return list;
    }

    @Test
    void theSchoolYearStartsInSeptember() {
        assertThat(YearSummaryService.schoolYear(LocalDate.of(2026, 9, 1))).isEqualTo(2026);
        assertThat(YearSummaryService.schoolYear(LocalDate.of(2027, 1, 15))).isEqualTo(2026);
        assertThat(YearSummaryService.schoolYear(LocalDate.of(2027, 8, 31))).isEqualTo(2026);
    }

    @Test
    void aYearWithNothingInItNamesNoChapter() {
        assertThat(YearSummaryService.best(List.of())).isEmpty();
        assertThat(YearSummaryService.grown(List.of())).isEmpty();
        // questions worth no points: nothing to divide by
        List<Answer> worthless = answers(1, 0, 1, 1, 1, 1, 1, 1).stream()
                .map(a -> new Answer(1L, a.itemId(), 1L, 0, 0, a.at())).toList();
        assertThat(YearSummaryService.best(worthless)).isEmpty();
        assertThat(YearSummaryService.grown(worthless)).isEmpty();
    }

    @Test
    void theBestChapterNeedsEnoughQuestionsAndAtLeastHalfThePoints() {
        List<Answer> all = new ArrayList<>(answers(1, 0, 1, 1, 1, 1)); // 100%, but four questions
        all.addAll(answers(2, 0, 1, 1, 1, 1, 0));
        all.addAll(answers(3, 0, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0));
        assertThat(YearSummaryService.best(all)).contains(new Best(3L, 80, 10)); // as good, with more behind it
        assertThat(YearSummaryService.best(answers(4, 0, 1, 1, 0, 0, 0))).isEmpty();
    }

    @Test
    void aChapterGrewWhenTheLaterAnswersAreClearlyBetter() {
        List<Answer> all = new ArrayList<>(answers(1, 0, 0, 0, 1, 1, 1, 1));
        all.addAll(answers(2, 0, 1, 1, 1, 0, 0, 0)); // went down
        all.addAll(answers(3, 0, 1, 1, 1, 1, 1, 1)); // stayed
        assertThat(YearSummaryService.grown(all)).contains(new Grown(1L, 33, 100));
        assertThat(YearSummaryService.grown(answers(5, 0, 0, 0, 1, 1, 1))).isEmpty(); // too few on one side
    }

    /** One test's answers share a moment: they are never set against each other. */
    @Test
    void theAnswersOfOneTestAreNotSplit() {
        List<Answer> test = answers(1, 0, 0, 0, 0, 1, 1, 1).stream()
                .map(a -> new Answer(1L, a.itemId(), 1L, 2, a.earned(), T0)).toList();
        assertThat(YearSummaryService.grown(test)).isEmpty();
        List<Answer> withNext = new ArrayList<>(test);
        withNext.addAll(answers(1, 5, 1, 1, 1));
        assertThat(YearSummaryService.grown(withNext)).contains(new Grown(1L, 50, 100));
    }
}
