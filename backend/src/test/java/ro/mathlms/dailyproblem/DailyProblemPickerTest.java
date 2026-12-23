package ro.mathlms.dailyproblem;

import org.junit.jupiter.api.Test;
import ro.mathlms.dailyproblem.DailyProblemPool.Candidate;
import ro.mathlms.mastery.EnMasteryService.ChapterToWorkOn;

import java.time.Instant;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/** Which problem comes next: from which chapter, and whose turn it is. */
class DailyProblemPickerTest {

    private static final long FRACTII = 1;
    private static final long RADICALI = 2;
    private static final long ARII = 3;
    private static final Instant MONDAY = Instant.parse("2026-12-21T10:00:00Z");
    private static final Instant TUESDAY = Instant.parse("2026-12-22T10:00:00Z");

    private static ChapterToWorkOn weak(long chapter) {
        return new ChapterToWorkOn(chapter, true);
    }

    private static ChapterToWorkOn fine(long chapter) {
        return new ChapterToWorkOn(chapter, false);
    }

    private static Candidate exercise(long id, long chapter) {
        return new Candidate(null, id, chapter, false);
    }

    /** The picked exercise's id, null when there is none. */
    private static Long pick(List<ChapterToWorkOn> workOrder, Map<Long, Instant> lastGiven, Candidate... candidates) {
        return DailyProblemPicker.pick(workOrder, lastGiven, List.of(candidates), chapter -> chapter)
                .map(Candidate::exerciseId).orElse(null);
    }

    @Test
    void theFirstWeakChapterComesFirstWithItsFirstProblem() {
        assertThat(pick(List.of(weak(RADICALI), weak(FRACTII)), Map.of(),
                exercise(10, FRACTII), exercise(20, RADICALI), exercise(21, RADICALI))).isEqualTo(20);
    }

    @Test
    void weakChaptersTakeTurnsTheOneLeftAloneLongestFirst() {
        List<ChapterToWorkOn> order = List.of(weak(RADICALI), weak(FRACTII));
        Candidate[] problems = {exercise(10, FRACTII), exercise(20, RADICALI)};

        assertThat(pick(order, Map.of(RADICALI, MONDAY), problems)).isEqualTo(10);
        assertThat(pick(order, Map.of(RADICALI, MONDAY, FRACTII, TUESDAY), problems)).isEqualTo(20);
    }

    @Test
    void aChapterThatGoesWellWaitsUntilNoWeakOneHasAProblem() {
        List<ChapterToWorkOn> order = List.of(weak(RADICALI), fine(FRACTII));

        assertThat(pick(order, Map.of(RADICALI, TUESDAY), exercise(10, FRACTII), exercise(20, RADICALI))).isEqualTo(20);
        assertThat(pick(order, Map.of(RADICALI, TUESDAY), exercise(10, FRACTII))).isEqualTo(10);
    }

    @Test
    void aChapterTheStudentHasNotMetGivesNothing() {
        assertThat(pick(List.of(weak(RADICALI)), Map.of(), exercise(30, ARII))).isNull();
        assertThat(pick(List.of(), Map.of(), exercise(30, ARII))).isNull();
    }

    @Test
    void aSectionCountsAsItsChapter() {
        long puteri = 21; // a section of Radicali
        List<Candidate> problems = List.of(exercise(10, FRACTII), exercise(20, puteri));

        assertThat(DailyProblemPicker.pick(List.of(weak(RADICALI), weak(FRACTII)), Map.of(), problems,
                page -> page == puteri ? RADICALI : page)).get().extracting(Candidate::exerciseId).isEqualTo(20L);
        assertThat(DailyProblemPicker.pick(List.of(weak(RADICALI), weak(FRACTII)), Map.of(puteri, MONDAY), problems,
                page -> page == puteri ? RADICALI : page)).get().extracting(Candidate::exerciseId).isEqualTo(10L);
    }
}
