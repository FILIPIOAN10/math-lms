package ro.mathlms.quiz;

/** The points one paper got at one requirement a), b)... of a problem. */
public record PartPoints(Long attemptId, Long partId, Integer points) {
}
