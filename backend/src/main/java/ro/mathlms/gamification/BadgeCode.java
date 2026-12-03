package ro.mathlms.gamification;

/** The badges a student can earn (V89), each with the name shown on it. */
public enum BadgeCode {
    /** Seven days in a row with a review. */
    STREAK_7("Seria de 7 zile"),
    /** Thirty days in a row with a review. */
    STREAK_30("Seria de 30 de zile"),
    /** An EN chapter at 80% or more (once per chapter; ref_key = the chapter id). */
    CHAPTER_MASTERED("Capitol stăpânit"),
    /** A graded test with every point. */
    PERFECT_TEST("Test perfect"),
    /** The first graded EN mock (a test with SUBIECTUL I, II and III). */
    FIRST_MOCK("Prima simulare"),
    /** A "Test asemănător" done better than the paper it was made from. */
    COMEBACK("Revenire"),
    /** The estimated EN grade reached the student's own target. */
    GOAL_REACHED("Ținta atinsă");

    private final String title;

    BadgeCode(String title) {
        this.title = title;
    }

    public String title() {
        return title;
    }
}
