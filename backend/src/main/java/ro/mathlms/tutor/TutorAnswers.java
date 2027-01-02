package ro.mathlms.tutor;

import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.List;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.function.Supplier;

/**
 * What the tutor writes from the lessons: the hints of a question, „De ce am greșit?" and the answers of the student's
 * box. This side only bounds the time; who may ask, and for what, is for the services that call it. Every failure is a
 * {@link TutorException} worded for the teacher.
 */
@Component
public class TutorAnswers {

    static final String TOO_SLOW = "Tutorul a lucrat prea mult la această întrebare. Încearcă din nou.";
    static final String FAILED = "Tutorul nu a putut scrie indiciile. Încearcă din nou.";

    /** USD per million tokens, only for the estimate the teacher sees. */
    private static final double INPUT_PRICE = 0.10;
    private static final double OUTPUT_PRICE = 0.50;

    /** The levels with their pages, or why there are none. */
    public record Answer(boolean answered, List<Step> steps, Refusal refusal, String strategy, Double bestDistance,
                         int inputTokens, int outputTokens, double costUsd) {
    }

    public record Step(int level, String text, List<Source> sources) {
    }

    public record Source(int n, String code, String title, int bookPage) {
    }

    /** {@code reason}: no_passages, too_far, not_covered or no_citation; {@code message}: "Nu am asta în manual." */
    public record Refusal(String reason, String message) {
    }

    /** One earlier message of the student's box, oldest first: {@code role} is "user" or "bot". */
    public record Turn(String role, String text) {
    }

    /**
     * Two or three sentences from the lessons with the pages they rely on, or a refusal; {@code question} is the
     * standalone question it searched for (a follow-up rewritten with the history).
     */
    public record Explanation(boolean answered, String text, List<Source> sources, Refusal refusal, String question,
                              boolean rewritten, int inputTokens, int outputTokens, double costUsd) {
    }

    /** A draft for the teacher of why an option is wrong, or a refusal. */
    public record MistakeDraft(boolean answered, String text, List<Source> sources, Refusal refusal, int inputTokens,
                               int outputTokens, double costUsd) {
    }

    private final HintWriter hints;
    private final MistakeWriter mistakes;
    private final ExplanationWriter explanations;
    private final Duration timeout;

    TutorAnswers(HintWriter hints, MistakeWriter mistakes, ExplanationWriter explanations, TutorProperties properties) {
        this.hints = hints;
        this.mistakes = mistakes;
        this.explanations = explanations;
        this.timeout = properties.timeout();
    }

    /** Up to three levels for one exercise; {@code slot} is its exam position ("I.1"), or null to search by meaning. */
    public Answer help(String statement, String slot, int levels) {
        return inTime(() -> hints.write(statement, slot, levels));
    }

    /** Why {@code chosen} is wrong, from the lessons; {@code correct} may be null. */
    public MistakeDraft mistake(String statement, String slot, String chosen, String correct) {
        return inTime(() -> mistakes.write(statement, slot, chosen, correct));
    }

    /** The student's box: an explanation of {@code question} from the lessons, {@code history} for a follow-up. */
    public Explanation explain(String question, List<Turn> history) {
        return inTime(() -> explanations.write(question, history));
    }

    /**
     * The whole answer is several calls one after the other, and nginx gives up after 60 s: past {@code app.tutor.timeout}
     * the person is told, and the calls not made yet are not made.
     */
    private <T> T inTime(Supplier<T> work) {
        FutureTask<T> task = new FutureTask<>(work::get);
        Thread.ofVirtual().name("tutor-answer").start(task);
        try {
            return task.get(timeout.toMillis(), TimeUnit.MILLISECONDS);
        } catch (TimeoutException e) {
            task.cancel(true);
            throw new TutorException(TOO_SLOW, e);
        } catch (InterruptedException e) {
            task.cancel(true);
            Thread.currentThread().interrupt();
            throw new TutorException(FAILED, e);
        } catch (ExecutionException e) {
            if (e.getCause() instanceof RuntimeException cause) {
                throw cause;
            }
            throw new TutorException(FAILED, e.getCause());
        }
    }

    static double costUsd(int inputTokens, int outputTokens) {
        return Math.round(inputTokens * INPUT_PRICE + outputTokens * OUTPUT_PRICE) / 1_000_000.0;
    }
}
