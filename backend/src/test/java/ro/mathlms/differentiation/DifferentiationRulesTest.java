package ro.mathlms.differentiation;

import org.junit.jupiter.api.Test;
import ro.mathlms.differentiation.DifferentiationRules.Kind;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class DifferentiationRulesTest {

    @Test
    void theLevelComesFromTheShareOnTheChosenChapters() {
        assertThat(DifferentiationRules.level(49, 100, 10)).isEqualTo(1);
        assertThat(DifferentiationRules.level(50, 100, 10)).isEqualTo(2);
        assertThat(DifferentiationRules.level(79, 100, 10)).isEqualTo(2);
        assertThat(DifferentiationRules.level(80, 100, 10)).isEqualTo(3);
        assertThat(DifferentiationRules.level(100, 100, 10)).isEqualTo(3);
    }

    @Test
    void fewerThanFiveQuestionsAnsweredIsLevelOne() {
        assertThat(DifferentiationRules.level(40, 40, 4)).isEqualTo(1);
        assertThat(DifferentiationRules.level(0, 0, 0)).isEqualTo(1);
        assertThat(DifferentiationRules.level(50, 50, 5)).isEqualTo(3);
    }

    @Test
    void tenQuestionsAtLevelTwoAreTwoEasySixMediumTwoHard() {
        assertThat(DifferentiationRules.composition(2, 10))
                .isEqualTo(Map.of(Kind.EASY, 2, Kind.MEDIUM, 6, Kind.HARD, 2));
        assertThat(DifferentiationRules.composition(1, 8))
                .isEqualTo(Map.of(Kind.EASY, 5, Kind.MEDIUM, 3, Kind.HARD, 0));
        assertThat(DifferentiationRules.composition(3, 5))
                .isEqualTo(Map.of(Kind.EASY, 0, Kind.MEDIUM, 2, Kind.HARD, 3));
        for (int level = 1; level <= 3; level++) {
            for (int n = 1; n <= 20; n++) {
                assertThat(DifferentiationRules.composition(level, n).values().stream().mapToInt(Integer::intValue).sum())
                        .isEqualTo(n);
            }
        }
    }

    @Test
    void aShortKindIsFilledFromTheNeighbouringOne() {
        Map<Kind, List<Long>> pool = Map.of(Kind.EASY, List.of(1L, 2L, 3L), Kind.MEDIUM, List.of(10L),
                Kind.HARD, List.of(20L, 21L, 22L, 23L));
        // level 3, 5 questions: 2 medium + 3 hard wanted; one medium only, so a hard one stands in for it
        assertThat(DifferentiationRules.pick(3, 5, pool)).containsExactlyInAnyOrder(10L, 20L, 21L, 22L, 23L);
        // level 1, 4 questions: 2 easy + 2 medium wanted; one medium only, so a third easy one stands in
        assertThat(DifferentiationRules.pick(1, 4, pool)).hasSize(4).contains(10L).doesNotContain(20L, 21L, 22L, 23L);
        // the bank is too small: everything there is, nothing twice
        assertThat(DifferentiationRules.pick(2, 20, pool)).hasSize(8).doesNotHaveDuplicates();
    }

    @Test
    void aStudentWellAboveTheirLevelIsSuggestedTheNextOne() {
        assertThat(DifferentiationRules.suggestUp(1, 85)).isTrue();
        assertThat(DifferentiationRules.suggestUp(1, 84)).isFalse();
        assertThat(DifferentiationRules.suggestUp(2, 90)).isTrue();
        assertThat(DifferentiationRules.suggestUp(3, 100)).isFalse();
    }

    @Test
    void theKindOfAQuestionComesFromItsSuccess() {
        assertThat(DifferentiationRules.kindOf("EASY")).isEqualTo(Kind.EASY);
        assertThat(DifferentiationRules.kindOf("HARD")).isEqualTo(Kind.HARD);
        assertThat(DifferentiationRules.kindOf("NEW")).isEqualTo(Kind.MEDIUM); // too few answers to tell
    }
}
