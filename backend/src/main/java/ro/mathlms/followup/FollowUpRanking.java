package ro.mathlms.followup;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * „Test asemănător”: in what order the replacements for one lost question are offered, and which one each question of
 * the paper gets by default. Pure: the service finds the options, this only orders and picks.
 */
final class FollowUpRanking {

    /** Where a replacement comes from; in a tie a question from the teacher's tests goes before the collection's. */
    enum Origin { QUESTION, RECAP }

    /**
     * One replacement: its origin and id, whether it is on an EN chapter of the lost question, whether it is the same
     * kind (a grilă or a typed number for one of those, a problem for a problem), how near by meaning it is ({@code
     * null} = not measured, or not near enough), and whether it already went into some test (the collection's unused
     * exercises go first, like the catch-up homework).
     */
    record Option(Origin origin, long id, boolean sameChapter, boolean sameKind, Double distance, boolean used) {

        String key() {
            return origin + ":" + id;
        }
    }

    /** The teacher thinks in EN chapters: the chapter first, then the kind, then the meaning. */
    static final Comparator<Option> ORDER = Comparator.comparing((Option o) -> !o.sameChapter())
            .thenComparing(o -> !o.sameKind())
            .thenComparingDouble(o -> o.distance() == null ? Double.MAX_VALUE : o.distance())
            .thenComparing(Option::origin)
            .thenComparing(Option::used)
            .thenComparingLong(Option::id);

    private FollowUpRanking() {
    }

    /** The best {@code limit} of {@code options}, best first. */
    static List<Option> rank(List<Option> options, int limit) {
        return options.stream().sorted(ORDER).limit(limit).toList();
    }

    /**
     * For each lost question, in the paper's order, the index of the first of its options that no earlier question
     * took ({@code null} when all of them were): the same question twice in one test would check nothing new.
     */
    static List<Integer> suggest(List<List<Option>> perQuestion) {
        Set<String> taken = new HashSet<>();
        List<Integer> picks = new ArrayList<>();
        for (List<Option> options : perQuestion) {
            Integer pick = null;
            for (int i = 0; i < options.size() && pick == null; i++) {
                if (taken.add(options.get(i).key())) {
                    pick = i;
                }
            }
            picks.add(pick);
        }
        return picks;
    }
}
