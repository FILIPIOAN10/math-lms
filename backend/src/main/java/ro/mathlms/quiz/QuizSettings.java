package ro.mathlms.quiz;

/** What a teacher sets on a test besides its questions (the „Test nou” dialog and the test's settings). */
public record QuizSettings(
        String title,
        String description,
        Long schoolClassId,       // null = every student may take the test
        Integer timeLimitMinutes, // null = untimed
        boolean practiceAllowed,
        Long chapterId,           // null = not tagged with a chapter
        Integer maxAttempts       // null = handed in as often as they like
) {
    /** A test the app builds for a class: untimed, not for practice, untagged, the usual number of attempts. */
    public static QuizSettings generated(String title, String description, Long schoolClassId) {
        return new QuizSettings(title, description, schoolClassId, null, false, null, Quiz.DEFAULT_ATTEMPTS);
    }
}
