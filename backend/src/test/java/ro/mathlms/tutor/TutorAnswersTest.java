package ro.mathlms.tutor;

import org.junit.jupiter.api.Test;
import ro.mathlms.tutor.TutorAnswers.Answer;
import ro.mathlms.tutor.TutorAnswers.Explanation;
import ro.mathlms.tutor.TutorAnswers.MistakeDraft;

import java.time.Duration;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** What the tutor writes, in a bounded time: nobody waits for ever. */
class TutorAnswersTest {

    private static final Answer HELP = new Answer(false, List.of(), null, "vector", 0.3, 100, 20, 0.00002);
    private static final MistakeDraft MISTAKE = new MistakeDraft(false, "", List.of(), null, 50, 10, 0.00001);

    private static final Explanation EXPLANATION =
            new Explanation(false, "", List.of(), null, "q", false, 30, 5, 0.00001);

    private final HintWriter hints = mock(HintWriter.class);
    private final MistakeWriter mistakes = mock(MistakeWriter.class);
    private final ExplanationWriter explanations = mock(ExplanationWriter.class);

    private TutorAnswers answers(Duration timeout) {
        return new TutorAnswers(hints, mistakes, explanations,
                new TutorProperties(true, timeout, false, 20));
    }

    @Test
    void eachQuestionGoesToItsWriter() {
        when(hints.write("s", "I.1", 3)).thenReturn(HELP);
        when(mistakes.write("s", null, "a", "b")).thenReturn(MISTAKE);
        when(explanations.write("q", List.of())).thenReturn(EXPLANATION);
        TutorAnswers answers = answers(Duration.ofSeconds(20));

        assertThat(answers.help("s", "I.1", 3)).isSameAs(HELP);
        assertThat(answers.mistake("s", null, "a", "b")).isSameAs(MISTAKE);
        assertThat(answers.explain("q", List.of())).isSameAs(EXPLANATION);
    }

    @Test
    void aFailureReachesTheTeacherInItsOwnWords() {
        when(hints.write("s", null, 3)).thenThrow(new TutorException("Google e ocupat."));

        assertThatThrownBy(() -> answers(Duration.ofSeconds(20)).help("s", null, 3))
                .isInstanceOf(TutorException.class).hasMessage("Google e ocupat.");
    }

    @Test
    void pastTheTimeTheTeacherIsToldAndTheWorkIsStopped() throws Exception {
        CountDownLatch stopped = new CountDownLatch(1);
        when(hints.write("s", null, 3)).thenAnswer(call -> {
            try {
                Thread.sleep(20_000);
            } catch (InterruptedException e) {
                stopped.countDown();
            }
            return HELP;
        });

        assertThatThrownBy(() -> answers(Duration.ofMillis(100)).help("s", null, 3))
                .isInstanceOf(TutorException.class).hasMessage(TutorAnswers.TOO_SLOW);
        assertThat(stopped.await(5, TimeUnit.SECONDS)).isTrue();
    }

    @Test
    void theCostIsTheTutorsEstimate() {
        assertThat(TutorAnswers.costUsd(1_000_000, 1_000_000)).isEqualTo(0.6);
        assertThat(TutorAnswers.costUsd(1500, 400)).isEqualTo(0.00035);
    }
}
