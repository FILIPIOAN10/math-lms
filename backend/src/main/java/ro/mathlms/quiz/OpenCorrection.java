package ro.mathlms.quiz;

/** A grilă or a number one paper got wrong (or left blank) and its student has not tried to correct yet. */
public record OpenCorrection(Long attemptId, Long itemId) {
}
