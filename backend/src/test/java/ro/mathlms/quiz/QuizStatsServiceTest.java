package ro.mathlms.quiz;

import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import ro.mathlms.quiz.QuizStatsDtos.ItemStatDto;
import ro.mathlms.quiz.QuizStatsDtos.QuizStatsDto;

import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class QuizStatsServiceTest {

    private final QuizRepository quizRepository = mock(QuizRepository.class);
    private final QuizItemRepository itemRepository = mock(QuizItemRepository.class);
    private final QuizAttemptRepository attemptRepository = mock(QuizAttemptRepository.class);
    private final ItemResponseRepository responseRepository = mock(ItemResponseRepository.class);
    private final QuizOptionRepository optionRepository = mock(QuizOptionRepository.class);
    private final QuizItemPartRepository partRepository = mock(QuizItemPartRepository.class);
    private final QuizStatsService service = new QuizStatsService(quizRepository, itemRepository, attemptRepository,
            responseRepository, optionRepository, partRepository);

    private final Quiz quiz = withId(new Quiz("Simulare EN", null), 10L);
    private final QuizItem grila = withId(new QuizItem(quiz, 1, QuizItemType.SINGLE_CHOICE, "g", 5, null), 100L);
    private final QuizItem deschis = withId(new QuizItem(quiz, 2, QuizItemType.OPEN, "d", 10, "barem"), 101L);

    private static <T> T withId(T entity, long id) {
        ReflectionTestUtils.setField(entity, "id", id);
        return entity;
    }

    private void givenGradedScores(Integer... scores) {
        when(quizRepository.findById(10L)).thenReturn(Optional.of(quiz));
        when(itemRepository.findByQuizIdOrderByPosition(10L)).thenReturn(List.of(grila, deschis));
        java.util.concurrent.atomic.AtomicLong ids = new java.util.concurrent.atomic.AtomicLong();
        List<QuizAttemptRepository.CountedAttemptRow> rows = java.util.Arrays.stream(scores)
                .map(score -> row(ids.incrementAndGet(), score)).toList();
        when(attemptRepository.findCountedAttempts(10L)).thenReturn(rows);
        when(responseRepository.findItemStatsByAttemptIds(any())).thenReturn(List.of());
    }

    private static QuizAttemptRepository.CountedAttemptRow row(long attemptId, int score) {
        return new QuizAttemptRepository.CountedAttemptRow() {
            @Override
            public Long getAttemptId() {
                return attemptId;
            }

            @Override
            public Integer getScore() {
                return score;
            }
        };
    }

    @Test
    void unknownQuizIsNotFound() {
        when(quizRepository.findById(404L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.getStats(404L)).isInstanceOf(QuizNotFoundException.class);
    }

    @Test
    void aQuizNobodyFinishedHasEmptyStats() {
        givenGradedScores();

        QuizStatsDto stats = service.getStats(10L);

        assertThat(stats.gradedAttempts()).isZero();
        verify(responseRepository, never()).findItemStatsByAttemptIds(any()); // an empty IN list is not portable
        assertThat(stats.averageScore()).isNull();
        assertThat(stats.averagePercent()).isNull();
        assertThat(stats.maxScore()).isEqualTo(15);
        assertThat(stats.distribution()).hasSize(4).allSatisfy(b -> assertThat(b.count()).isZero());
        assertThat(stats.items()).hasSize(2).allSatisfy(i -> {
            assertThat(i.correctRate()).isNull();
            assertThat(i.averagePoints()).isNull();
        });
    }

    @Test
    void averageAndDistributionComeFromTheGradedScores() {
        // max 15 -> grades 10, 8,20, 6,40 and 2,80
        givenGradedScores(15, 12, 9, 3);

        QuizStatsDto stats = service.getStats(10L);

        assertThat(stats.gradedAttempts()).isEqualTo(4);
        assertThat(stats.averageScore()).isEqualTo(9.75);
        assertThat(stats.averagePercent()).isEqualTo(65);
        assertThat(stats.distribution()).extracting(QuizStatsDtos.BucketDto::count)
                .containsExactly(1, 1, 1, 1); // sub 5 (3), 5 – 6,99 (9), 7 – 8,99 (12), 9 – 10 (15)
    }

    @Test
    void eachGroupStartsAtItsGrade() {
        when(quizRepository.findById(10L)).thenReturn(Optional.of(quiz));
        QuizItem nine = withId(new QuizItem(quiz, 1, QuizItemType.OPEN, "d", 9, null), 102L);
        when(itemRepository.findByQuizIdOrderByPosition(10L)).thenReturn(List.of(nine));
        when(attemptRepository.findCountedAttempts(10L)).thenReturn(List.of(row(1, 3), row(2, 4), row(3, 6), row(4, 8)));
        when(responseRepository.findItemStatsByAttemptIds(any())).thenReturn(List.of());

        // max 9 -> grades 4, 5, 7 and 9: each of the last three opens its group
        assertThat(service.getStats(10L).distribution()).extracting(QuizStatsDtos.BucketDto::count).containsExactly(1, 1, 1, 1);
    }

    @Test
    void aPerfectScoreLandsInTheTopBucket() {
        givenGradedScores(15);

        assertThat(service.getStats(10L).distribution().get(3).count()).isEqualTo(1);
    }

    @Test
    void perItemStatsUseTheNumberOfGradedAttemptsAsDenominator() {
        givenGradedScores(15, 5, 0, 10);
        // grila: answered by 3 of the 4 students, 2 right (the 4th left it blank = counts as wrong)
        // deschis: 4 responses, 30 points awarded in total
        when(responseRepository.findItemStatsByAttemptIds(List.of(1L, 2L, 3L, 4L))).thenReturn(List.of(
                new ItemStat(100L, 3L, 2L, 10L),
                new ItemStat(101L, 4L, 0L, 30L)));

        List<ItemStatDto> items = service.getStats(10L).items();

        assertThat(items.get(0).itemId()).isEqualTo(100L);
        assertThat(items.get(0).correctRate()).isEqualTo(0.5);      // 2 / 4
        assertThat(items.get(0).averagePoints()).isEqualTo(2.5);    // 10 / 4
        assertThat(items.get(1).correctRate()).isNull();            // open items have no right/wrong
        assertThat(items.get(1).averagePoints()).isEqualTo(7.5);    // 30 / 4
    }

    @Test
    void aProblemSaysHowEachRequirementWent() {
        givenGradedScores(15, 9, 7, 0);
        QuizItemPart a = withId(new QuizItemPart(deschis, 0, "Arată că x = 25.", 4, "barem a"), 300L);
        QuizItemPart b = withId(new QuizItemPart(deschis, 1, "Calculează aria.", 6, "barem b"), 301L);
        when(partRepository.findByItemIdInOrderByItemIdAscPositionAsc(List.of(101L))).thenReturn(List.of(a, b));
        when(responseRepository.findPartPointsByAttemptIds(List.of(1L, 2L, 3L, 4L))).thenReturn(List.of(
                new PartPoints(1L, 300L, 4), new PartPoints(1L, 301L, 6),
                new PartPoints(2L, 300L, 4), new PartPoints(2L, 301L, 0),
                new PartPoints(3L, 300L, 2), new PartPoints(3L, 301L, 0))); // the fourth left the problem blank

        List<ItemStatDto> items = service.getStats(10L).items();

        assertThat(items.get(1).parts()).containsExactly(
                new QuizStatsDtos.PartStatDto(300L, "a", "Arată că x = 25.", 4, 2.5, 2, 1),
                new QuizStatsDtos.PartStatDto(301L, "b", "Calculează aria.", 6, 1.5, 1, 3));
        assertThat(items.get(0).parts()).isEmpty(); // a grilă has its options instead
    }

    @Test
    void aProblemWithoutRequirementsIsOneRow() {
        givenGradedScores(15, 9, 0);
        when(responseRepository.findAwardedByAttemptIds(List.of(1L, 2L, 3L))).thenReturn(List.of(
                new AwardedPoints(1L, 100L, 5), new AwardedPoints(1L, 101L, 10),
                new AwardedPoints(2L, 100L, 5), new AwardedPoints(2L, 101L, 4),
                new AwardedPoints(3L, 101L, 0)));

        assertThat(service.getStats(10L).items().get(1).parts()).containsExactly(
                new QuizStatsDtos.PartStatDto(null, null, null, 10, 14 / 3.0, 1, 1));
    }

    @Test
    void withoutPapersAProblemHasNothingToSayYet() {
        givenGradedScores();

        assertThat(service.getStats(10L).items().get(1).parts()).isEmpty();
        verify(responseRepository, never()).findPartPointsByAttemptIds(any()); // an empty IN list is not portable
    }

    @Test
    void everyOptionSaysHowManyStudentsChoseIt() {
        givenGradedScores(15, 10, 5);
        QuizOption right = withId(new QuizOption(grila, 0, "4", true), 200L);
        QuizOption wrong = withId(new QuizOption(grila, 1, "5", false), 201L);
        wrong.explainMistake("A adunat numărătorii.");
        when(optionRepository.findByItemIdInOrderByItemIdAscPositionAsc(List.of(100L, 101L))).thenReturn(List.of(right, wrong));
        when(responseRepository.findChoicesByAttemptIds(List.of(1L, 2L, 3L))).thenReturn(List.of(
                new OptionChoice(1L, 100L, 200L, true),
                new OptionChoice(2L, 100L, 201L, false))); // the third left it blank

        ItemStatDto stat = service.getStats(10L).items().get(0);

        assertThat(stat.options()).containsExactly(
                new QuizStatsDtos.OptionStatDto(200L, "a", "4", true, 1, null, null, 0, 0, 0, 0),
                new QuizStatsDtos.OptionStatDto(201L, "b", "5", false, 1, "A adunat numărătorii.", null, 0, 0, 0, 0));
        assertThat(stat.suspect()).isNull(); // three students prove nothing
        assertThat(stat.guessedRight()).isNull();
        assertThat(service.getStats(10L).items().get(1).options()).isEmpty();
    }

    @Test
    void everyOptionSaysHowSureTheStudentsWhoChoseItWere() {
        givenGradedScores(15, 10, 5, 5, 5, 5, 0);
        QuizOption right = withId(new QuizOption(grila, 0, "4", true), 200L);
        QuizOption wrong = withId(new QuizOption(grila, 1, "5", false), 201L);
        when(optionRepository.findByItemIdInOrderByItemIdAscPositionAsc(List.of(100L, 101L))).thenReturn(List.of(right, wrong));
        when(responseRepository.findChoicesByAttemptIds(List.of(1L, 2L, 3L, 4L, 5L, 6L, 7L))).thenReturn(List.of(
                new OptionChoice(1L, 100L, 200L, true, Confidence.GUESS),
                new OptionChoice(2L, 100L, 200L, true, Confidence.GUESS),
                new OptionChoice(3L, 100L, 200L, true, Confidence.GUESS),
                new OptionChoice(4L, 100L, 200L, true, Confidence.THINK),
                new OptionChoice(5L, 100L, 201L, false, Confidence.SURE),
                new OptionChoice(6L, 100L, 201L, false, Confidence.SURE),
                new OptionChoice(7L, 100L, 201L, false, null))); // a timed test, or not tapped

        ItemStatDto stat = service.getStats(10L).items().get(0);

        // chosen, then: said how sure, "Știu sigur", "Am ghicit"
        assertThat(stat.options()).containsExactly(
                new QuizStatsDtos.OptionStatDto(200L, "a", "4", true, 4, null, null, 0, 4, 0, 3),
                new QuizStatsDtos.OptionStatDto(201L, "b", "5", false, 3, null, null, 0, 2, 2, 0));
        assertThat(stat.guessedRight()).isEqualTo(new QuizStatsDtos.GuessedRightDto(3, 4));
    }
}
