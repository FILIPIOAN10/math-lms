package ro.mathlms.quiz;

import org.junit.jupiter.api.Test;
import ro.mathlms.quiz.StudentFocus.ItemInfo;
import ro.mathlms.quiz.StudentFocus.Paper;
import ro.mathlms.quiz.StudentFocus.PartInfo;
import ro.mathlms.quiz.StudentFocus.Topic;
import ro.mathlms.quiz.StudentFocusDtos.QuizStudentsDto;
import ro.mathlms.quiz.StudentFocusDtos.StudentRowDto;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class StudentFocusTest {

    private static final Topic FRACTII = new Topic(1L, "A3", "Fracții");
    private static final Topic ARII = new Topic(2L, "G4", "Arii");
    private static final Topic PROCENTE = new Topic(3L, "A6", "Procente");

    // 1: Fracții 5p, 2: Fracții 5p, 3: Arii 10p, 4: Procente 5p, 5: no chapter 5p  -> 30p
    private static final List<ItemInfo> ITEMS = List.of(
            new ItemInfo(11L, "1", 5, FRACTII),
            new ItemInfo(12L, "2", 5, FRACTII),
            new ItemInfo(13L, "3", 10, ARII),
            new ItemInfo(14L, "4", 5, PROCENTE),
            new ItemInfo(15L, "5", 5, null));

    @Test
    void theWeakestStudentComesFirst() {
        QuizStudentsDto result = StudentFocus.build(ITEMS, List.of(
                new Paper(7L, "Ana", 70L, 30, Map.of(11L, 5, 12L, 5, 13L, 10, 14L, 5, 15L, 5)),
                new Paper(8L, "Bogdan", 80L, 10, Map.of(13L, 10))));

        assertThat(result.maxScore()).isEqualTo(30);
        assertThat(result.students()).extracting(StudentRowDto::fullName).containsExactly("Bogdan", "Ana");
    }

    @Test
    void aPerfectPaperHasNothingToWorkOn() {
        QuizStudentsDto result = StudentFocus.build(ITEMS, List.of(
                new Paper(7L, "Ana", 70L, 30, Map.of(11L, 5, 12L, 5, 13L, 10, 14L, 5, 15L, 5))));

        StudentRowDto ana = result.students().get(0);
        assertThat(ana.missed()).isEmpty();
        assertThat(ana.focus()).isEmpty();
    }

    @Test
    void aBlankQuestionCountsAsZeroAndIsListedAsMissed() {
        // nothing at all for 15 (no row) and 4 half-right
        QuizStudentsDto result = StudentFocus.build(ITEMS, List.of(
                new Paper(7L, "Ana", 70L, 22, Map.of(11L, 5, 12L, 5, 13L, 10, 14L, 2))));

        assertThat(result.students().get(0).missed()).containsExactly("4", "5");
    }

    @Test
    void focusIsTheChaptersUnderSeventyPercentMostPointsLostFirst() {
        // Fracții 3/10 (lost 7), Arii 0/10 (lost 10), Procente 4/5 = 80% -> not weak
        QuizStudentsDto result = StudentFocus.build(ITEMS, List.of(
                new Paper(7L, "Ana", 70L, 12, Map.of(11L, 3, 12L, 0, 13L, 0, 14L, 4, 15L, 5))));

        assertThat(result.students().get(0).focus())
                .extracting(t -> t.code() + " " + t.earned() + "/" + t.possible())
                .containsExactly("G4 0/10", "A3 3/10");
    }

    @Test
    void atMostTwoChaptersPerStudent() {
        QuizStudentsDto result = StudentFocus.build(ITEMS, List.of(
                new Paper(7L, "Ana", 70L, 0, Map.of())));

        assertThat(result.students().get(0).focus()).extracting(t -> t.code()).containsExactly("G4", "A3");
    }

    @Test
    void theClassFocusIsTheChaptersMostStudentsAreWeakAt() {
        QuizStudentsDto result = StudentFocus.build(ITEMS, List.of(
                // weak at Arii only
                new Paper(7L, "Ana", 70L, 20, Map.of(11L, 5, 12L, 5, 14L, 5, 15L, 5)),
                // weak at Arii and Procente
                new Paper(8L, "Bogdan", 80L, 15, Map.of(11L, 5, 12L, 5, 15L, 5)),
                // fine everywhere
                new Paper(9L, "Cora", 90L, 30, Map.of(11L, 5, 12L, 5, 13L, 10, 14L, 5, 15L, 5))));

        assertThat(result.classFocus())
                .extracting(t -> t.code() + " " + t.students() + " " + t.percent())
                .containsExactly("G4 2 33", "A6 1 67");
    }

    /** III.1: a) 2p Fracții, b) 3p Arii; III.2: a) 1p, b) 2p, c) 2p, all Procente. */
    private static final List<ItemInfo> PROBLEMS = List.of(
            new ItemInfo(21L, "III.1", 5, FRACTII, List.of(
                    new PartInfo(31L, "a", 2, FRACTII), new PartInfo(32L, "b", 3, ARII))),
            new ItemInfo(22L, "III.2", 5, PROCENTE, List.of(new PartInfo(41L, "a", 1, PROCENTE),
                    new PartInfo(42L, "b", 2, PROCENTE), new PartInfo(43L, "c", 2, PROCENTE))));

    private static Paper paper(String name, Map<Long, Integer> partPoints) {
        return new Paper(7L, name, 70L, partPoints.values().stream().mapToInt(Integer::intValue).sum(), Map.of(), partPoints,
                null);
    }

    @Test
    void aProblemSaysAtWhichRequirementsPointsWereLost() {
        QuizStudentsDto result = StudentFocus.build(PROBLEMS, List.of(
                paper("Ana", Map.of(31L, 2, 32L, 1, 41L, 1, 42L, 2, 43L, 2)),
                paper("Bogdan", Map.of(31L, 1, 32L, 1, 41L, 1, 42L, 1, 43L, 0)),
                paper("Cora", Map.of(31L, 2, 32L, 3, 41L, 1, 42L, 2, 43L, 2)),
                paper("Dan", Map.of()))); // a blank paper

        assertThat(result.students()).extracting(s -> s.fullName() + " " + s.missed()).containsExactly(
                "Dan [III.1, III.2]",                 // all of it: the problem's number is enough
                "Bogdan [III.1, III.2 b) și c)]",
                "Ana [III.1 b)]",
                "Cora []");
    }

    /** A problem about two chapters: what was lost at b) is not a gap in the chapter of a). */
    @Test
    void eachRequirementCountsForItsOwnChapter() {
        QuizStudentsDto result = StudentFocus.build(PROBLEMS, List.of(
                paper("Ana", Map.of(31L, 2, 32L, 0, 41L, 1, 42L, 2, 43L, 2))));

        assertThat(result.students().getFirst().focus())
                .extracting(t -> t.code() + " " + t.earned() + "/" + t.possible()).containsExactly("G4 0/3");
        assertThat(result.classFocus()).extracting(t -> t.code() + " " + t.percent()).containsExactly("G4 0");
    }

    @Test
    void noPapersMeansAnEmptyList() {
        QuizStudentsDto result = StudentFocus.build(ITEMS, List.of());

        assertThat(result.students()).isEmpty();
        assertThat(result.classFocus()).isEmpty();
    }
}
