package ro.mathlms.content;

import java.time.LocalDate;
import java.util.regex.Pattern;

/** Names a class that goes in the archive after the school year it was taught in: „8A” becomes „8A (2025–2026)”. */
final class SchoolYear {

    /** Classes are often tidied up after the new year has begun: until the end of October they are still last year's. */
    private static final int LAST_MONTH_TO_TIDY_UP = 10;
    /** A name that already says its year: „8A 2025-2026”, „8A 2025/26”. */
    private static final Pattern NAMES_A_YEAR = Pattern.compile("\\b20\\d{2}\\s*[-–/]\\s*(20)?\\d{2}\\b");
    static final int MAX_NAME = 120;

    private SchoolYear() {
    }

    /** The school year that ends, for a class put away on this day: „2025–2026”. */
    static String endingOn(LocalDate day) {
        int end = day.getMonthValue() <= LAST_MONTH_TO_TIDY_UP ? day.getYear() : day.getYear() + 1;
        return (end - 1) + "–" + end;
    }

    /**
     * The class's name in the archive. {@code copy} 1 is the plain one; 2, 3… tell apart classes with the same name put
     * away in the same year. A very long name is cut, never the year.
     */
    static String archiveName(String name, LocalDate day, int copy) {
        String year = NAMES_A_YEAR.matcher(name).find() ? "" : " (" + endingOn(day) + ")";
        String suffix = year + (copy > 1 ? " " + copy : "");
        String base = name.length() + suffix.length() <= MAX_NAME ? name
                : name.substring(0, MAX_NAME - suffix.length()).stripTrailing();
        return base + suffix;
    }
}
