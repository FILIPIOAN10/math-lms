package ro.mathlms.tutor;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import ro.mathlms.aiusage.AiUsageRecorder;

import java.time.Duration;
import java.util.List;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.function.Supplier;

/**
 * Who writes the hints, „De ce am greșit?" and the answers of the student's box ({@code app.tutor.answer-engine}):
 * {@code java}, this backend, or {@code python}, the tutor service as before. Same passages, same prompts, same answers
 * in shape. Whether the student's box is open is a switch of its own ({@link StudentTutorService}).
 */
@Component
public class TutorAnswers {

    /** USD per million tokens, only for the estimate the teacher sees (the tutor's own, {@code config.py}). */
    private static final double INPUT_PRICE = 0.10;
    private static final double OUTPUT_PRICE = 0.50;

    private final TutorIndexes.Engine engine;
    private final TutorClient client;
    private final HintWriter hints;
    private final MistakeWriter mistakes;
    private final ExplanationWriter explanations;
    private final AiUsageRecorder usage;
    private final Duration timeout;

    TutorAnswers(@Value("${app.tutor.answer-engine:java}") TutorIndexes.Engine engine, TutorClient client,
                 HintWriter hints, MistakeWriter mistakes, ExplanationWriter explanations, AiUsageRecorder usage,
                 TutorProperties properties) {
        this.engine = engine;
        this.client = client;
        this.hints = hints;
        this.mistakes = mistakes;
        this.explanations = explanations;
        this.usage = usage;
        this.timeout = properties.timeout();
    }

    /** Up to three levels for one exercise; {@code slot} is its exam position ("I.1"), or null to search by meaning. */
    public TutorClient.Answer help(String statement, String slot, int levels) {
        if (engine == TutorIndexes.Engine.JAVA) {
            return inTime(() -> hints.write(statement, slot, levels));
        }
        TutorClient.Answer answer = client.help(statement, slot, levels);
        recordService(HintWriter.FEATURE, answer.inputTokens(), answer.outputTokens());
        return answer;
    }

    /** Why {@code chosen} is wrong, from the lessons; {@code correct} may be null. */
    public TutorClient.MistakeDraft mistake(String statement, String slot, String chosen, String correct) {
        if (engine == TutorIndexes.Engine.JAVA) {
            return inTime(() -> mistakes.write(statement, slot, chosen, correct));
        }
        TutorClient.MistakeDraft answer = client.mistake(statement, slot, chosen, correct);
        recordService(MistakeWriter.FEATURE, answer.inputTokens(), answer.outputTokens());
        return answer;
    }

    /** The student's box: an explanation of {@code question} from the lessons, {@code history} for a follow-up. */
    public TutorClient.Explanation explain(String question, List<TutorClient.Turn> history) {
        if (engine == TutorIndexes.Engine.JAVA) {
            return inTime(() -> explanations.write(question, history));
        }
        TutorClient.Explanation answer = client.explain(question, history);
        recordService(ExplanationWriter.FEATURE, answer.inputTokens(), answer.outputTokens());
        return answer;
    }

    /** The service does not write its answers on the monthly AI bill; in Java, GeminiClient notes every call itself. */
    private void recordService(String feature, int input, int output) {
        if (input > 0 || output > 0) {
            usage.record(feature, "tutor", input, output);
        }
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
            throw new TutorException(TutorClient.TOO_SLOW, e);
        } catch (InterruptedException e) {
            task.cancel(true);
            Thread.currentThread().interrupt();
            throw new TutorException(TutorClient.FAILED, e);
        } catch (ExecutionException e) {
            if (e.getCause() instanceof RuntimeException cause) {
                throw cause;
            }
            throw new TutorException(TutorClient.FAILED, e.getCause());
        }
    }

    static double costUsd(int inputTokens, int outputTokens) {
        return Math.round(inputTokens * INPUT_PRICE + outputTokens * OUTPUT_PRICE) / 1_000_000.0;
    }
}
