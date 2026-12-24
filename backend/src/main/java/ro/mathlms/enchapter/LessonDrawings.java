package ro.mathlms.enchapter;

import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The drawings in a written-out page's text, each a "![description](desen:id)" (V73). The text is stored once, with
 * every drawing of the page; what a reader gets depends on which of them are approved now (V126).
 */
final class LessonDrawings {

    private static final Pattern DRAWING = Pattern.compile("!\\[([^\\]]*)]\\(desen:(\\d+)\\)");
    /** An id fits a long; anything longer names no drawing. */
    private static final int MAX_ID_DIGITS = 18;

    private LessonDrawings() {
    }

    /** The text with the approved drawings only: in place of any other, where to find that figure in the book. */
    static String onlyApproved(String markdown, Set<Long> approved) {
        return DRAWING.matcher(markdown).replaceAll(found -> {
            String id = found.group(2);
            boolean shown = id.length() <= MAX_ID_DIGITS && approved.contains(Long.valueOf(id));
            return Matcher.quoteReplacement(shown ? found.group() : inTheBook(found.group(1)));
        });
    }

    /** The same words as tutor/src/tutor/lesson_text.py puts for a figure it has no drawing of. */
    private static String inTheBook(String description) {
        String what = description.strip().replaceFirst("[.\\s]+$", "");
        return "*(" + (what.isEmpty() || what.equals("Figură") ? "O figură" : what) + ": o vezi pe pagina din carte.)*";
    }
}
