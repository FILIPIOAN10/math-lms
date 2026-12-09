package ro.mathlms.studyplan;

import org.junit.jupiter.api.Test;
import ro.mathlms.studyplan.StudyPlanGenerator.Item;
import ro.mathlms.studyplan.StudyPlanGenerator.ItemType;
import ro.mathlms.studyplan.StudyPlanGenerator.Week;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static ro.mathlms.studyplan.StudyPlanGenerator.ItemType.LESSON;
import static ro.mathlms.studyplan.StudyPlanGenerator.ItemType.MINI_TEST;
import static ro.mathlms.studyplan.StudyPlanGenerator.ItemType.MOCK;
import static ro.mathlms.studyplan.StudyPlanGenerator.ItemType.PRACTICE;
import static ro.mathlms.studyplan.StudyPlanGenerator.ItemType.REVIEW;

/** Which steps of the plan show as done, from the steps the student did lately (one chapter's chain at a time). */
class PlanProgressTest {

    private static final LocalDate MONDAY = LocalDate.of(2026, 12, 7);

    private static Item step(ItemType type, Long chapterId) {
        return new Item(type, chapterId, chapterId == null ? null : "A" + chapterId, chapterId == null ? null : "Capitol");
    }

    private static Week week(int number, Item... items) {
        return new Week(number, MONDAY.plusDays(7L * (number - 1)), MONDAY.plusDays(7L * (number - 1) + 6), false,
                List.of(items));
    }

    private static List<Boolean> done(Week week) {
        return week.items().stream().map(Item::done).toList();
    }

    @Test
    void aNewPlanHasNothingDone() {
        Item lesson = step(LESSON, 1L);
        assertThat(lesson.done()).isFalse();
        assertThat(done(PlanProgress.withDone(List.of(week(1, lesson)), Map.of()).getFirst())).containsExactly(false);
    }

    @Test
    void aStepTheStudentDidIsDoneAndTheOnesAfterItAreNot() {
        List<Week> weeks = PlanProgress.withDone(
                List.of(week(1, step(LESSON, 1L), step(PRACTICE, 1L), step(MINI_TEST, 1L))),
                Map.of(1L, Set.of(LESSON)));

        assertThat(done(weeks.getFirst())).containsExactly(true, false, false);
    }

    @Test
    void aLaterStepCoversTheStepsBeforeIt() {
        // Practising without reading the lesson again, or passing the mini test: what comes before is behind them.
        Week chapter = week(1, step(LESSON, 1L), step(PRACTICE, 1L), step(MINI_TEST, 1L));

        assertThat(done(PlanProgress.withDone(List.of(chapter), Map.of(1L, Set.of(PRACTICE))).getFirst()))
                .containsExactly(true, true, false);
        assertThat(done(PlanProgress.withDone(List.of(chapter), Map.of(1L, Set.of(MINI_TEST))).getFirst()))
                .containsExactly(true, true, true);
    }

    @Test
    void eachChapterCountsOnItsOwnInEveryWeek() {
        List<Week> weeks = PlanProgress.withDone(
                List.of(week(1, step(PRACTICE, 1L), step(MINI_TEST, 1L)), week(2, step(LESSON, 2L), step(PRACTICE, 2L))),
                Map.of(1L, Set.of(MINI_TEST)));

        assertThat(done(weeks.get(0))).containsExactly(true, true);
        assertThat(done(weeks.get(1))).containsExactly(false, false);
        assertThat(weeks.get(1).start()).isEqualTo(MONDAY.plusDays(7)); // the weeks themselves are as they were
        assertThat(weeks.get(1).items()).extracting(Item::code).containsExactly("A2", "A2");
    }

    @Test
    void aChaptersPracticeAndMiniTestWaitForGrileButItsLessonDoesNot() {
        // No grile for chapter 2 yet (no handed-in test with them, none open for practice): only its lesson can be done.
        List<Week> weeks = PlanProgress.withPractice(
                List.of(week(1, step(LESSON, 1L), step(PRACTICE, 1L), step(MINI_TEST, 1L)),
                        week(2, step(LESSON, 2L), step(PRACTICE, 2L), step(MINI_TEST, 2L), step(REVIEW, null), step(MOCK, null))),
                Set.of(1L));

        assertThat(weeks.get(0).items()).extracting(Item::available).containsExactly(true, true, true);
        assertThat(weeks.get(1).items()).extracting(Item::available).containsExactly(true, false, false, true, true);
    }

    @Test
    void doneAndAvailableAreKeptApart() {
        Week chapter = week(1, step(LESSON, 1L), step(PRACTICE, 1L));
        Week marked = PlanProgress.withPractice(PlanProgress.withDone(List.of(chapter), Map.of(1L, Set.of(PRACTICE))),
                Set.of()).getFirst();

        assertThat(marked.items()).extracting(Item::done).containsExactly(true, true);
        assertThat(marked.items()).extracting(Item::available).containsExactly(true, false);
        assertThat(step(LESSON, 1L).available()).isTrue(); // a plan fresh from the generator has everything available
    }

    @Test
    void theReviewAndTheMockPaperAreNeverMarked() {
        // Neither is a chapter's step: the review has its own count, a mock paper is never "done for the week".
        List<Week> weeks = PlanProgress.withDone(List.of(week(1, step(REVIEW, null), step(MOCK, null))),
                Map.of(1L, Set.of(LESSON, PRACTICE, MINI_TEST)));

        assertThat(done(weeks.getFirst())).containsExactly(false, false);
    }
}
