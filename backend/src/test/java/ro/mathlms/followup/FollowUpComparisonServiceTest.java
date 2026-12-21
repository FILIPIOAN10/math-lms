package ro.mathlms.followup;

import org.junit.jupiter.api.Test;
import ro.mathlms.followup.FollowUpDtos.ComparisonDto;
import ro.mathlms.followup.FollowUpDtos.PairDto;
import ro.mathlms.quiz.ItemResponse;
import ro.mathlms.quiz.ItemResponseRepository;
import ro.mathlms.quiz.Quiz;
import ro.mathlms.quiz.QuizAttempt;
import ro.mathlms.quiz.QuizAttemptRepository;
import ro.mathlms.quiz.QuizAttemptStatus;
import ro.mathlms.quiz.QuizItem;
import ro.mathlms.quiz.QuizItemRepository;
import ro.mathlms.quiz.QuizNotFoundException;
import ro.mathlms.quiz.QuizRepository;
import ro.mathlms.user.User;

import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** The edges of the comparison without a database (the whole flow is in FollowUpTestIntegrationTest). */
class FollowUpComparisonServiceTest {

    private final QuizAttemptRepository attempts = mock(QuizAttemptRepository.class);
    private final QuizRepository quizzes = mock(QuizRepository.class);
    private final QuizItemRepository items = mock(QuizItemRepository.class);
    private final ItemResponseRepository responses = mock(ItemResponseRepository.class);
    private final FollowUpComparisonService service = new FollowUpComparisonService(attempts, quizzes, items, responses);
    private final User student = mock(User.class);

    {
        when(student.getId()).thenReturn(7L);
    }

    private Quiz quiz(long id, String title, Long followUpOfAttempt) {
        Quiz quiz = mock(Quiz.class);
        when(quiz.getId()).thenReturn(id);
        when(quiz.getTitle()).thenReturn(title);
        when(quiz.getFollowUpOfAttemptId()).thenReturn(followUpOfAttempt);
        return quiz;
    }

    private QuizItem item(long id, int points, Long followUpOf) {
        QuizItem item = mock(QuizItem.class);
        when(item.getId()).thenReturn(id);
        when(item.getPoints()).thenReturn(points);
        when(item.getStatement()).thenReturn("Enunț " + id);
        when(item.getFollowUpOfItemId()).thenReturn(followUpOf);
        return item;
    }

    private QuizAttempt paper(long id, Quiz quiz, QuizAttemptStatus status) {
        QuizAttempt attempt = mock(QuizAttempt.class);
        when(attempt.getId()).thenReturn(id);
        when(attempt.getQuiz()).thenReturn(quiz);
        when(attempt.getStatus()).thenReturn(status);
        when(attempt.getStudent()).thenReturn(student);
        when(attempts.findById(id)).thenReturn(Optional.of(attempt));
        return attempt;
    }

    private ItemResponse answer(QuizItem item, Integer awarded) {
        ItemResponse response = mock(ItemResponse.class);
        when(response.getItem()).thenReturn(item);
        when(response.getAwardedPoints()).thenReturn(awarded);
        return response;
    }

    @Test
    void anUnknownPaperIsNotFound() {
        when(attempts.findById(99L)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> service.compare(99L)).isInstanceOf(QuizNotFoundException.class);
    }

    @Test
    void aPaperThatFollowsNothingAndHasNoFollowUpsComparesNothing() {
        paper(1L, quiz(10L, "Teză", null), QuizAttemptStatus.GRADED);
        when(quizzes.findByFollowUpOfAttemptIdOrderByIdAsc(1L)).thenReturn(List.of());

        assertThat(service.compare(1L)).isEqualTo(new ComparisonDto(null, List.of()));
    }

    @Test
    void aFollowUpStillBeingWrittenShowsNoComparisonYet() {
        paper(2L, quiz(20L, "Test asemănător", 1L), QuizAttemptStatus.IN_PROGRESS);
        when(quizzes.findByFollowUpOfAttemptIdOrderByIdAsc(2L)).thenReturn(List.of());

        assertThat(service.compare(2L).followsUp()).isNull();
    }

    @Test
    void anOldPaperDeletedSinceLeavesNothingToCompare() {
        paper(2L, quiz(20L, "Test asemănător", 1L), QuizAttemptStatus.GRADED);
        when(attempts.findById(1L)).thenReturn(Optional.empty());
        when(quizzes.findByFollowUpOfAttemptIdOrderByIdAsc(2L)).thenReturn(List.of());

        assertThat(service.compare(2L).followsUp()).isNull();
    }

    @Test
    void pairsInTheNewOrderBlankOnAGradedPaperIsZeroAndFullPointsCountAsUnderstood() {
        Quiz oldQuiz = quiz(10L, "Teză", null);
        QuizItem o1 = item(101L, 2, null), o2 = item(102L, 3, null), o3 = item(103L, 4, null);
        when(items.findByQuizIdOrderByPosition(10L)).thenReturn(List.of(o1, o2, o3));
        QuizAttempt old = paper(1L, oldQuiz, QuizAttemptStatus.GRADED);
        List<ItemResponse> answers1 = List.of(answer(o1, 0), answer(o2, null));
        when(responses.findByAttemptId(1L)).thenReturn(answers1); // o3 left blank

        Quiz newQuiz = quiz(20L, "Test asemănător", 1L);
        QuizItem n1 = item(201L, 3, 102L), n2 = item(202L, 2, 101L), n3 = item(203L, 4, 103L);
        QuizItem extra = item(204L, 1, null), lost = item(205L, 1, 999L); // not a pair; its old question is gone
        when(items.findByQuizIdOrderByPosition(20L)).thenReturn(List.of(n1, n2, n3, extra, lost));
        paper(2L, newQuiz, QuizAttemptStatus.GRADED);
        List<ItemResponse> answers2 = List.of(answer(n1, 3), answer(n2, 1));
        when(responses.findByAttemptId(2L)).thenReturn(answers2); // n3 left blank
        when(quizzes.findByFollowUpOfAttemptIdOrderByIdAsc(2L)).thenReturn(List.of());

        var followsUp = service.compare(2L).followsUp();

        assertThat(followsUp.attemptId()).isEqualTo(1L);
        assertThat(followsUp.quizTitle()).isEqualTo("Teză");
        assertThat(followsUp.pairs()).containsExactly(
                new PairDto("2", "Enunț 102", 0, 3, "1", 3, 3),
                new PairDto("1", "Enunț 101", 0, 2, "2", 1, 2),
                new PairDto("3", "Enunț 103", 0, 4, "3", 0, 4));
        assertThat(followsUp.understood()).isEqualTo(1);
        assertThat(followsUp.total()).isEqualTo(3);
        assertThat(old).isNotNull();
    }

    @Test
    void onAPaperStillBeingGradedABlankAnswerIsNotMarkedYet() {
        Quiz oldQuiz = quiz(10L, "Teză", null);
        QuizItem o1 = item(101L, 2, null);
        when(items.findByQuizIdOrderByPosition(10L)).thenReturn(List.of(o1));
        paper(1L, oldQuiz, QuizAttemptStatus.GRADED);
        List<ItemResponse> answers1 = List.of(answer(o1, 2));
        when(responses.findByAttemptId(1L)).thenReturn(answers1);
        QuizItem n1 = item(201L, 2, 101L);
        when(items.findByQuizIdOrderByPosition(20L)).thenReturn(List.of(n1));
        paper(2L, quiz(20L, "Asemănător", 1L), QuizAttemptStatus.SUBMITTED);
        when(responses.findByAttemptId(2L)).thenReturn(List.of());
        when(quizzes.findByFollowUpOfAttemptIdOrderByIdAsc(2L)).thenReturn(List.of());

        PairDto pair = service.compare(2L).followsUp().pairs().get(0);

        assertThat(pair.oldAwarded()).isEqualTo(2);
        assertThat(pair.newAwarded()).isNull();
    }

    @Test
    void fromTheOldPaperEachFollowUpTestWrittenOrNot() {
        Quiz oldQuiz = quiz(10L, "Teză", null);
        QuizItem o1 = item(101L, 2, null);
        when(items.findByQuizIdOrderByPosition(10L)).thenReturn(List.of(o1));
        QuizAttempt old = paper(1L, oldQuiz, QuizAttemptStatus.GRADED);
        List<ItemResponse> answers1 = List.of(answer(o1, 0));
        when(responses.findByAttemptId(1L)).thenReturn(answers1);

        Quiz written = quiz(20L, "Asemănător 1", 1L);
        Quiz notYet = quiz(30L, "Asemănător 2", 1L);
        QuizItem w1 = item(201L, 2, 101L);
        when(items.findByQuizIdOrderByPosition(20L)).thenReturn(List.of(w1));
        List<QuizItem> notYetItems = List.of(item(301L, 2, 101L), item(302L, 1, null));
        when(items.findByQuizIdOrderByPosition(30L)).thenReturn(notYetItems);
        when(quizzes.findByFollowUpOfAttemptIdOrderByIdAsc(1L)).thenReturn(List.of(written, notYet));
        QuizAttempt open = paper(5L, written, QuizAttemptStatus.IN_PROGRESS);
        QuizAttempt done = paper(4L, written, QuizAttemptStatus.GRADED);
        List<ItemResponse> answers4 = List.of(answer(w1, 2));
        when(responses.findByAttemptId(4L)).thenReturn(answers4);
        when(attempts.findByStudentIdOrderByStartedAtDesc(7L)).thenReturn(List.of(open, done, old));

        var followUps = service.compare(1L).followUps();

        assertThat(followUps).hasSize(2);
        assertThat(followUps.get(0)).isEqualTo(new FollowUpDtos.FollowUpTestDto(20L, "Asemănător 1", 4L, QuizAttemptStatus.GRADED, 1, 1));
        assertThat(followUps.get(1)).isEqualTo(new FollowUpDtos.FollowUpTestDto(30L, "Asemănător 2", null, null, 0, 1));
    }
}
