package ro.mathlms.aigrading;

import ro.mathlms.storage.StorageProperties;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.PlatformTransactionManager;
import ro.mathlms.quiz.InvalidQuizException;
import ro.mathlms.quiz.ItemResponseRepository;
import ro.mathlms.quiz.Quiz;
import ro.mathlms.quiz.QuizAttempt;
import ro.mathlms.quiz.QuizAttemptRepository;
import ro.mathlms.quiz.QuizItem;
import ro.mathlms.quiz.QuizItemPartRepository;
import ro.mathlms.quiz.QuizItemRepository;
import ro.mathlms.storage.FileService;
import ro.mathlms.user.ConsentPolicy;
import ro.mathlms.user.ConsentState;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import tools.jackson.databind.ObjectMapper;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/** What bounds the bill: the daily limit, and nothing queued while the feature is off. */
class AiGradingServiceTest {

    private final AiGradeProposalRepository repository = mock(AiGradeProposalRepository.class);
    private final AnswerGrader grader = mock(AnswerGrader.class);
    private final QuizAttemptRepository attempts = mock(QuizAttemptRepository.class);
    private final QuizItemRepository items = mock(QuizItemRepository.class);

    private AiGradingService service(boolean enabled, int dailyLimit) {
        return new AiGradingService(repository, attempts, items,
                mock(QuizItemPartRepository.class), mock(ItemResponseRepository.class),
                mock(ro.mathlms.quiz.QuizRepository.class), mock(FileService.class),
                List.of(grader), new AiGradingProperties(enabled, "fake", dailyLimit, 5, 20, 1800), new ObjectMapper(),
                Clock.fixed(Instant.parse("2026-10-26T10:00:00Z"), ZoneOffset.UTC), mock(PlatformTransactionManager.class),
                new StorageProperties("photos", "images", null, null, null), new ConsentPolicy(true));
    }

    @Test
    void stopsForTheDayOnceTheLimitIsReached() throws Exception {
        AiGradeProposal waiting = mock(AiGradeProposal.class);
        when(repository.claimNext()).thenReturn(java.util.Optional.of(waiting));
        // the day of the school: 26 October in Bucharest
        when(repository.reserveDailyRun(java.time.LocalDate.parse("2026-10-26"), 300L)).thenReturn(0);

        assertThat(service(true, 300).processNext()).isFalse();

        verify(waiting, never()).start(any());
        verify(grader, never()).grade(any());
    }

    @Test
    void queuesNothingWhileTheFeatureIsOff() {
        service(false, 300).submitted(mock(QuizAttempt.class), List.of(), Map.of());

        verifyNoInteractions(repository);
    }

    /** A paper whose teacher has automatic proposals on, of a student who agreed to the account but not to the AI. */
    private QuizAttempt paperWithoutTheAiAgreement() {
        User ana = new User("ana@scoala.ro", "Ana Pop", Role.STUDENT);
        ana.changeConsent(ConsentState.GIVEN, false);
        Quiz quiz = new Quiz("Simulare EN", null);
        quiz.autoProposeGrades(true);
        QuizAttempt attempt = new QuizAttempt(quiz, ana);
        attempt.submit();
        when(attempts.findById(50L)).thenReturn(Optional.of(attempt));
        return attempt;
    }

    @Test
    void asksNothingAboutAStudentWithoutTheAgreementForTheAi() {
        QuizAttempt paper = paperWithoutTheAiAgreement();
        AiGradingService service = service(true, 300);

        service.submitted(paper, List.of(mock(QuizItem.class)), Map.of());
        assertThatThrownBy(() -> service.request(50L, 100L)).isInstanceOf(InvalidQuizException.class)
                .hasMessage(AiGradingService.NO_AGREEMENT);

        verifyNoInteractions(repository);
    }

    @Test
    void sendsNothingWhenTheAgreementWasTakenBackWhileTheAnswerWaited() throws Exception {
        paperWithoutTheAiAgreement();
        AiGradeProposal waiting = new AiGradeProposal(50L, 100L, Instant.parse("2026-10-26T09:00:00Z"));
        ReflectionTestUtils.setField(waiting, "id", 7L);
        QuizItem item = mock(QuizItem.class);
        when(item.getId()).thenReturn(100L);
        when(items.findById(100L)).thenReturn(Optional.of(item));
        when(grader.provider()).thenReturn("fake");
        when(repository.claimNext()).thenReturn(Optional.of(waiting));
        when(repository.reserveDailyRun(java.time.LocalDate.parse("2026-10-26"), 300L)).thenReturn(1);
        when(repository.findById(7L)).thenReturn(Optional.of(waiting));

        assertThat(service(true, 300).processNext()).isTrue();

        verify(grader, never()).grade(any());
        assertThat(waiting.getStatus()).isEqualTo(AiProposalStatus.FAILED);
        assertThat(waiting.getError()).isEqualTo(AiGradingService.NO_AGREEMENT);
    }
}
