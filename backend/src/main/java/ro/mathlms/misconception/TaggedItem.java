package ro.mathlms.misconception;

/** A question that has a wrong option tagged with {@code misconceptionId}: what a catch-up homework is made of. */
public record TaggedItem(Long misconceptionId, Long itemId, Long quizId, String statement) {
}
