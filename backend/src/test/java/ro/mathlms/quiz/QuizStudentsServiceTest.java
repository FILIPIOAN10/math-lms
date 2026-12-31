package ro.mathlms.quiz;

import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import ro.mathlms.enchapter.EnArea;
import ro.mathlms.enchapter.EnChapter;
import ro.mathlms.quiz.StudentFocusDtos.QuizStudentsDto;

import java.time.Instant;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class QuizStudentsServiceTest {

    private final QuizRepository quizRepository = mock(QuizRepository.class);
    private final QuizItemRepository itemRepository = mock(QuizItemRepository.class);
    private final QuizAttemptRepository attemptRepository = mock(QuizAttemptRepository.class);
    private final ItemResponseRepository responseRepository = mock(ItemResponseRepository.class);
    private final QuizItemPartRepository partRepository = mock(QuizItemPartRepository.class);
    private final EnChapterLinks links = mock(EnChapterLinks.class);
    private final EnChapterLinks.Resolved resolved = mock(EnChapterLinks.Resolved.class);
    private final QuizStudentsService service =
            new QuizStudentsService(quizRepository, itemRepository, attemptRepository, responseRepository, partRepository, links);

    private final Quiz quiz = withId(new Quiz("Simulare EN", null), 10L);
    private final QuizItem first = withId(new QuizItem(quiz, 1, QuizItemType.SINGLE_CHOICE, "g", 5, null), 100L);
    private final QuizItem second = withId(new QuizItem(quiz, 2, QuizItemType.OPEN, "d", 5, "barem"), 101L);

    private static <T> T withId(T entity, long id) {
        ReflectionTestUtils.setField(entity, "id", id);
        return entity;
    }

    private static QuizAttemptRepository.CountedPaperRow paper(long attemptId, long studentId, String name, int score) {
        return new QuizAttemptRepository.CountedPaperRow() {
            public Long getAttemptId() { return attemptId; }
            public Long getStudentId() { return studentId; }
            public String getFullName() { return name; }
            public Integer getScore() { return score; }
            public Instant getParentSeenAt() { return null; }
        };
    }

    private void givenQuiz() {
        when(quizRepository.existsById(10L)).thenReturn(true);
        when(itemRepository.findByQuizIdOrderByPosition(10L)).thenReturn(List.of(first, second));
        when(links.resolve(any())).thenReturn(resolved);
    }

    @Test
    void unknownQuizIsNotFound() {
        assertThatThrownBy(() -> service.forQuiz(404L)).isInstanceOf(QuizNotFoundException.class);
    }

    @Test
    void noPapersAsksNothingMore() {
        givenQuiz();
        when(attemptRepository.findCountedPapers(10L)).thenReturn(List.of());

        QuizStudentsDto result = service.forQuiz(10L);

        assertThat(result.students()).isEmpty();
        assertThat(result.maxScore()).isEqualTo(10);
        verify(responseRepository, never()).findAwardedByAttemptIds(any()); // an empty IN list is not portable
    }

    @Test
    void aProblemIsReadRequirementByRequirement() {
        givenQuiz();
        QuizItemPart a = withId(new QuizItemPart(second, 0, "a", 2, null), 300L);
        QuizItemPart b = withId(new QuizItemPart(second, 1, "b", 3, null), 301L);
        when(partRepository.findByItemIdInOrderByItemIdAscPositionAsc(List.of(101L))).thenReturn(List.of(a, b));
        EnChapter fractii = withId(new EnChapter("A3", "Fracții", EnArea.ALGEBRA, 3, null), 50L);
        EnChapter arii = withId(new EnChapter("G4", "Arii", EnArea.GEOMETRY, 4, null), 51L);
        when(resolved.partChapter(a)).thenReturn(fractii);
        when(resolved.partChapter(b)).thenReturn(arii);
        when(attemptRepository.findCountedPapers(10L)).thenReturn(List.of(
                paper(1L, 7L, "Ana", 8), paper(2L, 8L, "Bogdan", 5)));
        when(responseRepository.findAwardedByAttemptIds(List.of(1L, 2L))).thenReturn(List.of(
                new AwardedPoints(1L, 100L, 5), new AwardedPoints(1L, 101L, 3), new AwardedPoints(2L, 100L, 5)));
        when(responseRepository.findPartPointsByAttemptIds(List.of(1L, 2L))).thenReturn(List.of(
                new PartPoints(1L, 300L, 0), new PartPoints(1L, 301L, 3))); // Bogdan left the problem blank

        QuizStudentsDto result = service.forQuiz(10L);

        assertThat(result.students()).extracting(s -> s.fullName() + " " + s.missed())
                .containsExactly("Bogdan [2]", "Ana [2 a)]");
        assertThat(result.classFocus()).extracting(t -> t.code() + " " + t.students() + " " + t.percent())
                .containsExactly("A3 2 0", "G4 1 50");
    }

    @Test
    void eachPaperGetsItsOwnPointsAndMissedQuestions() {
        givenQuiz();
        when(attemptRepository.findCountedPapers(10L)).thenReturn(List.of(
                paper(1L, 7L, "Ana", 10), paper(2L, 8L, "Bogdan", 5)));
        when(responseRepository.findAwardedByAttemptIds(any())).thenReturn(List.of(
                new AwardedPoints(1L, 100L, 5), new AwardedPoints(1L, 101L, 5),
                new AwardedPoints(2L, 100L, 5), new AwardedPoints(2L, 101L, null)));

        QuizStudentsDto result = service.forQuiz(10L);

        assertThat(result.quizId()).isEqualTo(10L);
        assertThat(result.students()).extracting(s -> s.fullName() + " " + s.score() + " " + s.missed())
                .containsExactly("Bogdan 5 [2]", "Ana 10 []");
    }
}
