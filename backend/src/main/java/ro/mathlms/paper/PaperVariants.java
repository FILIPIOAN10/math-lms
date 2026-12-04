package ro.mathlms.paper;

import ro.mathlms.quiz.AttemptOrder;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Random;
import java.util.function.Function;

/**
 * 7.3: the order one printed variant (A–D) shows its questions and grilă options in. The same shuffle the app uses for
 * an attempt ({@link AttemptOrder}), seeded by the printing's seed and the letter instead of the attempt id: a reprint
 * is identical, A differs from B, questions move only inside their section (SUBIECTUL I stays first), and the
 * requirements a), b)… of a problem are never touched (they belong to their question). A printing with one variant
 * keeps the teacher's order. A paper attempt shows the same order in the app, so the letters the student ticks, the
 * barem and the sheet agree.
 */
public final class PaperVariants {

    private static final String ALL = "ABCD";

    private PaperVariants() {
    }

    /** The letters of a printing with {@code variants} variants (1, 2 or 4). */
    public static List<String> letters(int variants) {
        if (variants != 1 && variants != 2 && variants != 4) {
            throw new IllegalArgumentException("variants must be 1, 2 or 4, was " + variants);
        }
        return ALL.substring(0, variants).chars().mapToObj(c -> String.valueOf((char) c)).toList();
    }

    /** True for a letter the printing has. */
    public static boolean valid(char letter, int variants) {
        int index = ALL.indexOf(letter);
        return index >= 0 && index < variants;
    }

    /** The questions of variant {@code letter}, from the teacher's order. */
    public static <T> List<T> items(List<T> items, Function<T, String> sectionOf, long seed, char letter, int variants) {
        if (variants == 1) {
            return items;
        }
        return AttemptOrder.withinSections(items, sectionOf, variantSeed(seed, letter));
    }

    /** One grilă's options in variant {@code letter}. */
    public static <T> List<T> options(List<T> options, long seed, char letter, int variants, Long itemId) {
        if (variants == 1 || options.size() < 2) {
            return options;
        }
        List<T> shuffled = new ArrayList<>(options);
        Collections.shuffle(shuffled, new Random(AttemptOrder.mix(AttemptOrder.mix(variantSeed(seed, letter)) ^ itemId)));
        return shuffled;
    }

    /** The option letter at {@code index}, as the app and the sheet write it ("a", "b"…). */
    public static String letter(int index) {
        return String.valueOf((char) ('a' + index));
    }

    private static long variantSeed(long seed, char letter) {
        return AttemptOrder.mix(seed + 31L * (ALL.indexOf(letter) + 1));
    }
}
