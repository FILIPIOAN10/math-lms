package ro.mathlms.followup;

import org.junit.jupiter.api.Test;
import ro.mathlms.followup.FollowUpRanking.Origin;
import ro.mathlms.followup.FollowUpRanking.Option;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class FollowUpRankingTest {

    private static Option question(long id, boolean sameChapter, boolean sameKind, Double distance) {
        return new Option(Origin.QUESTION, id, sameChapter, sameKind, distance, true);
    }

    private static Option exercise(long id, boolean used) {
        return new Option(Origin.RECAP, id, true, false, null, used);
    }

    @Test
    void sameChapterFirstThenSameKindThenNearestByMeaningThenQuestionsBeforeUnusedThenUsedExercises() {
        Option otherChapterNear = question(1, false, true, 0.04);
        Option sameChapterFar = question(2, true, true, null);
        Option sameChapterNear = question(3, true, true, 0.10);
        Option sameChapterOtherKind = question(4, true, false, null);
        Option usedExercise = exercise(5, true);
        Option freshExercise = exercise(6, false);

        List<Option> ranked = FollowUpRanking.rank(List.of(otherChapterNear, usedExercise, sameChapterFar,
                freshExercise, sameChapterOtherKind, sameChapterNear), 10);

        assertThat(ranked).containsExactly(sameChapterNear, sameChapterFar, sameChapterOtherKind, freshExercise,
                usedExercise, otherChapterNear);
    }

    @Test
    void keepsAtMostTheLimit() {
        List<Option> ranked = FollowUpRanking.rank(List.of(question(1, true, true, null), question(2, true, true, null),
                question(3, true, true, null)), 2);

        assertThat(ranked).extracting(Option::id).containsExactly(1L, 2L);
    }

    @Test
    void eachLostQuestionGetsTheFirstOptionNoEarlierQuestionTook() {
        Option a = question(1, true, true, null);
        Option b = exercise(2, false);
        Option c = question(3, true, true, null);

        List<Integer> picks = FollowUpRanking.suggest(List.of(List.of(a, b), List.of(a, b), List.of(a, b), List.of(c)));

        assertThat(picks).containsExactly(0, 1, null, 0); // the third has nothing left of its own
    }
}
