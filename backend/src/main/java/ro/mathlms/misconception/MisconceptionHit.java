package ro.mathlms.misconception;

import ro.mathlms.quiz.Confidence;

import java.time.Instant;

/**
 * One handed-in answer that touches a typical mistake: the student chose a wrong option tagged with it
 * ({@code wrong} true), or answered right a question that has such an option ({@code wrong} false: the mistake avoided).
 * {@code confidence} is how sure the student said they were (V117), null when not said.
 */
public record MisconceptionHit(Long studentId, Long misconceptionId, Long quizId, Instant at, boolean wrong,
                               Confidence confidence) {
}
