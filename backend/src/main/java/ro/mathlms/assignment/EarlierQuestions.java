package ro.mathlms.assignment;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Which questions of the class's older tests a homework can bring back, with no database in sight:
 * <ul>
 *   <li>only from a topic the class last met at least {@link #GAP} ago, and not one the new test is about;</li>
 *   <li>the topics most overdue first: one it knew badly is due again after 2 weeks, one it knew well after 8;</li>
 *   <li>one question of each topic, then a second of each; inside a topic, the one fewest students knew;</li>
 *   <li>never one almost nobody knew: too hard for a reminder, or its right answer is marked wrong.</li>
 * </ul>
 */
final class EarlierQuestions {

    /** A topic met more recently than this is still being worked on. */
    static final Duration GAP = Duration.ofDays(14);

    /** With fewer students, nobody knowing a question says nothing about the question. */
    private static final int ENOUGH_STUDENTS = 4;

    private EarlierQuestions() {
    }

    /**
     * One question as the class had it in one test: when, and how many of the {@code students} who handed the test in
     * knew it. {@code words} = the statement (the same words are the same question); {@code usable} = it can be asked
     * again and marked without the teacher.
     */
    record Met(Long itemId, String words, String topic, Instant at, int knew, int students, boolean usable) {

        private boolean knownByAlmostNobody() {
            return students >= ENOUGH_STUDENTS && knew * 4 < students;
        }

        private double share() {
            return (double) knew / students;
        }
    }

    /** The questions to offer, best first. {@code current} = the topics the class works on now, in this test or another. */
    static List<Met> choose(Collection<Met> met, Set<String> current, Set<String> wordsInTest, Instant now) {
        Map<String, Instant> lastMet = new HashMap<>();
        met.forEach(m -> lastMet.merge(m.topic(), m.at(), (a, b) -> a.isAfter(b) ? a : b));
        Map<String, Met> latest = new HashMap<>(); // by words: given several times, as the class had it last
        met.stream().filter(Met::usable).sorted(Comparator.comparing(Met::at).thenComparing(Met::itemId))
                .forEach(m -> latest.put(m.words(), m));

        Map<String, List<Met>> old = latest.values().stream()
                .filter(m -> !current.contains(m.topic()) && !lastMet.get(m.topic()).isAfter(now.minus(GAP)))
                .collect(Collectors.groupingBy(Met::topic));
        List<List<Met>> topics = old.entrySet().stream()
                .sorted(Comparator.comparingDouble((Map.Entry<String, List<Met>> t) ->
                                overdue(t.getValue(), Duration.between(lastMet.get(t.getKey()), now))).reversed()
                        .thenComparing(Map.Entry::getKey))
                .map(t -> t.getValue().stream()
                        .filter(m -> !m.knownByAlmostNobody() && !wordsInTest.contains(m.words()))
                        .sorted(Comparator.comparingDouble(Met::share).thenComparing(Met::at).thenComparing(Met::itemId))
                        .toList())
                .toList();
        int most = topics.stream().mapToInt(List::size).max().orElse(0);
        List<Met> chosen = new ArrayList<>();
        for (int round = 0; round < most; round++) {
            for (List<Met> topic : topics) {
                if (round < topic.size()) {
                    chosen.add(topic.get(round));
                }
            }
        }
        return chosen;
    }

    /** How late a topic is: 1 = due now, 2 = twice as long ago as it should have been. */
    private static double overdue(List<Met> topic, Duration since) {
        double knew = topic.stream().mapToInt(Met::knew).sum();
        double asked = topic.stream().mapToInt(Met::students).sum();
        int weeks = knew / asked < 0.5 ? 2 : knew / asked < 0.8 ? 4 : 8;
        return (double) since.toHours() / Duration.ofDays(7L * weeks).toHours();
    }

    /** What the test's own grile usually weigh (the smaller on a tie), so the old ones never outweigh the new; 1 without any. */
    static int usualPoints(List<Integer> points) {
        Map<Integer, Long> counts = points.stream().collect(Collectors.groupingBy(p -> p, Collectors.counting()));
        return counts.entrySet().stream()
                .max(Map.Entry.<Integer, Long>comparingByValue()
                        .thenComparing(Map.Entry.<Integer, Long>comparingByKey().reversed()))
                .map(Map.Entry::getKey).orElse(1);
    }
}
