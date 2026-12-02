package ro.mathlms.quiz;

/** The points one answer earned ({@code points} null while not graded). */
public record AwardedPoints(Long attemptId, Long itemId, Integer points) {
}
