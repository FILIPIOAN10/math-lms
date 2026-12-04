package ro.mathlms.differentiation;

import java.util.ArrayList;
import java.util.EnumMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 7.2: the rules of a differentiated homework, in one place so they are easy to change. A student's level comes from
 * their share of points on the chosen EN chapters; each level gets its own mix of easy, medium and hard questions (the
 * difficulty the question bank works out from the answers: easy above 75% success, medium 40–75%, hard below 40%).
 */
public final class DifferentiationRules {

    /** Below this share of the points: level 1. */
    static final int LEVEL_TWO_FROM = 50;
    /** From this share of the points: level 3. */
    static final int LEVEL_THREE_FROM = 80;
    /** Fewer questions answered on the chapters than this: too little to tell, level 1. */
    static final int MIN_QUESTIONS = 5;
    /** A student who scores this much on their set is suggested the next level next time. */
    static final int SUGGEST_UP_FROM = 85;

    /** A question's difficulty as the bank judges it; a question with too few answers counts as medium. */
    public enum Kind { EASY, MEDIUM, HARD }

    /** Per level (1–3), the share of easy, medium and hard questions, in percent. */
    private static final int[][] MIX = {
            {60, 40, 0},
            {20, 60, 20},
            {0, 40, 60},
    };

    private DifferentiationRules() {
    }

    /** The level for {@code earned} of {@code possible} points over {@code questions} questions on the chosen chapters. */
    public static int level(int earned, int possible, int questions) {
        if (questions < MIN_QUESTIONS || possible <= 0) {
            return 1;
        }
        if (earned * 100L < (long) LEVEL_TWO_FROM * possible) {
            return 1;
        }
        return earned * 100L < (long) LEVEL_THREE_FROM * possible ? 2 : 3;
    }

    /** How many easy, medium and hard questions a set of {@code count} has at {@code level} (largest remainders). */
    public static Map<Kind, Integer> composition(int level, int count) {
        int[] mix = MIX[checked(level) - 1];
        Map<Kind, Integer> result = new EnumMap<>(Kind.class);
        int given = 0;
        double[] rest = new double[3];
        for (Kind kind : Kind.values()) {
            double exact = count * mix[kind.ordinal()] / 100.0;
            int whole = (int) Math.floor(exact + 1e-9);
            result.put(kind, whole);
            rest[kind.ordinal()] = exact - whole;
            given += whole;
        }
        while (given < count) {
            int best = 0;
            for (int k = 1; k < 3; k++) {
                if (rest[k] > rest[best] + 1e-9) {
                    best = k;
                }
            }
            Kind kind = Kind.values()[best];
            result.put(kind, result.get(kind) + 1);
            rest[best] = -1;
            given++;
        }
        return result;
    }

    /**
     * {@code count} questions for {@code level} from {@code pool} (question ids per kind, best first): each kind as the
     * composition asks, a kind that runs short filled from the nearest one. Fewer when the whole pool is smaller.
     */
    public static List<Long> pick(int level, int count, Map<Kind, List<Long>> pool) {
        Map<Kind, Integer> wanted = composition(level, count);
        Set<Long> chosen = new LinkedHashSet<>();
        Map<Kind, Integer> next = new EnumMap<>(Kind.class);
        for (Kind kind : Kind.values()) {
            List<Long> ids = pool.getOrDefault(kind, List.of());
            int take = Math.min(wanted.get(kind), ids.size());
            for (int i = 0; i < take; i++) {
                chosen.add(ids.get(i));
            }
            next.put(kind, take);
        }
        for (Kind wantedKind : Kind.values()) {
            int shortBy = wanted.get(wantedKind) - next.get(wantedKind);
            for (Kind neighbour : neighbours(wantedKind, level)) {
                List<Long> ids = pool.getOrDefault(neighbour, List.of());
                while (shortBy > 0 && next.get(neighbour) < ids.size()) {
                    chosen.add(ids.get(next.get(neighbour)));
                    next.put(neighbour, next.get(neighbour) + 1);
                    shortBy--;
                }
            }
        }
        return new ArrayList<>(chosen);
    }

    /** The kinds to fill a short {@code kind} from, nearest first: medium leans towards the level's own side. */
    private static List<Kind> neighbours(Kind kind, int level) {
        return switch (kind) {
            case EASY -> List.of(Kind.MEDIUM, Kind.HARD);
            case HARD -> List.of(Kind.MEDIUM, Kind.EASY);
            case MEDIUM -> level >= 3 ? List.of(Kind.HARD, Kind.EASY) : List.of(Kind.EASY, Kind.HARD);
        };
    }

    /** Whether a student of {@code level} who scored {@code percent} on their set should go up a level next time. */
    public static boolean suggestUp(int level, int percent) {
        return level < 3 && percent >= SUGGEST_UP_FROM;
    }

    /** The bank's difficulty (EASY, MEDIUM, HARD, or NEW for too few answers) as a kind of question. */
    public static Kind kindOf(String difficulty) {
        if ("EASY".equals(difficulty)) {
            return Kind.EASY;
        }
        return "HARD".equals(difficulty) ? Kind.HARD : Kind.MEDIUM;
    }

    static int checked(int level) {
        if (level < 1 || level > 3) {
            throw new IllegalArgumentException("Nivelul e 1, 2 sau 3");
        }
        return level;
    }
}
