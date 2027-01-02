package ro.mathlms.tutor;

import org.junit.jupiter.api.Test;
import ro.mathlms.tutor.TutorClient.Answer;
import ro.mathlms.tutor.TutorClient.Explanation;
import ro.mathlms.tutor.TutorClient.MistakeDraft;
import ro.mathlms.tutor.TutorIndexes.Engine;

import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/** The switch between the two writers of the hints: the one not chosen is never asked, and nobody waits for ever. */
class TutorAnswersTest {

    private static final Answer HELP = new Answer(false, List.of(), null, "vector", 0.3, 100, 20, 0.00002);
    private static final MistakeDraft MISTAKE = new MistakeDraft(false, "", List.of(), null, 50, 10, 0.00001);

    private static final Explanation EXPLANATION =
            new Explanation(false, "", List.of(), null, "q", false, 30, 5, 0.00001);

    private final TutorClient client = mock(TutorClient.class);
    private final HintWriter hints = mock(HintWriter.class);
    private final MistakeWriter mistakes = mock(MistakeWriter.class);
    private final ExplanationWriter explanations = mock(ExplanationWriter.class);
    private final List<String> recorded = new ArrayList<>();

    private TutorAnswers answers(Engine engine, Duration timeout) {
        return new TutorAnswers(engine, client, hints, mistakes, explanations,
                (feature, model, in, out) -> recorded.add(feature + " " + model + " " + in + " " + out),
                new TutorProperties(true, "http://localhost:8001", "t", timeout, false, 20));
    }

    @Test
    void javaDoesNotAskTheTutorServiceAndLeavesTheBillToTheClient() {
        when(hints.write("s", "I.1", 3)).thenReturn(HELP);
        when(mistakes.write("s", null, "a", "b")).thenReturn(MISTAKE);
        when(explanations.write("q", List.of())).thenReturn(EXPLANATION);
        TutorAnswers java = answers(Engine.JAVA, Duration.ofSeconds(20));

        assertThat(java.help("s", "I.1", 3)).isSameAs(HELP);
        assertThat(java.mistake("s", null, "a", "b")).isSameAs(MISTAKE);
        assertThat(java.explain("q", List.of())).isSameAs(EXPLANATION);
        verifyNoInteractions(client);
        assertThat(recorded).isEmpty();
    }

    @Test
    void pythonLeavesItToTheServiceAndNotesWhatItCost() {
        when(client.help("s", "I.1", 3)).thenReturn(HELP);
        when(client.mistake("s", null, "a", "b")).thenReturn(MISTAKE);
        when(client.explain("q", List.of())).thenReturn(EXPLANATION);
        TutorAnswers python = answers(Engine.PYTHON, Duration.ofSeconds(20));

        assertThat(python.help("s", "I.1", 3)).isSameAs(HELP);
        assertThat(python.mistake("s", null, "a", "b")).isSameAs(MISTAKE);
        assertThat(python.explain("q", List.of())).isSameAs(EXPLANATION);
        verifyNoInteractions(hints, mistakes, explanations);
        assertThat(recorded).containsExactly("tutor-hints tutor 100 20", "tutor-mistake tutor 50 10",
                "tutor-explain tutor 30 5");
    }

    @Test
    void aFailureReachesTheTeacherInItsOwnWords() {
        when(hints.write("s", null, 3)).thenThrow(new TutorException("Google e ocupat."));

        assertThatThrownBy(() -> answers(Engine.JAVA, Duration.ofSeconds(20)).help("s", null, 3))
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

        assertThatThrownBy(() -> answers(Engine.JAVA, Duration.ofMillis(100)).help("s", null, 3))
                .isInstanceOf(TutorException.class).hasMessage(TutorClient.TOO_SLOW);
        assertThat(stopped.await(5, TimeUnit.SECONDS)).isTrue();
    }

    @Test
    void theCostIsTheTutorsEstimate() {
        assertThat(TutorAnswers.costUsd(1_000_000, 1_000_000)).isEqualTo(0.6);
        assertThat(TutorAnswers.costUsd(1500, 400)).isEqualTo(0.00035);
    }
}
