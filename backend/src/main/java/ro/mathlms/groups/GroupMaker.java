package ro.mathlms.groups;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.Random;
import java.util.stream.IntStream;

/**
 * Splits a class into work groups by level. Pure: the students and their percents in, the groups out. Every student is
 * in exactly one group, no group is larger than asked, and the sizes differ by at most one.
 */
public final class GroupMaker {

    public enum Mode {
        /** Every group gets strong and weak students. */
        MIXED,
        /** Students of about the same level work together, the best group first. */
        LEVEL
    }

    /** {@code percent} null = no answers to go by: placed after everybody else. */
    public record Member(Long studentId, String fullName, Double percent) {
    }

    private GroupMaker() {
    }

    /**
     * {@code shuffle} null = the same groups every time; else {@code MIXED} draws lots within each row of students of
     * about the same level, so the groups change and stay balanced. {@code LEVEL} has nothing to draw.
     */
    public static List<List<Member>> make(List<Member> members, int size, Mode mode, Random shuffle) {
        if (members.isEmpty()) {
            return List.of();
        }
        List<Member> ordered = members.stream()
                .sorted(Comparator.comparing(Member::percent, Comparator.nullsLast(Comparator.reverseOrder()))).toList();
        int count = (ordered.size() + size - 1) / size;
        return mode == Mode.LEVEL ? slices(ordered, count) : snake(ordered, count, shuffle);
    }

    /** Row by row, one student for each group; every second row goes back the other way. */
    private static List<List<Member>> snake(List<Member> ordered, int count, Random shuffle) {
        List<List<Member>> groups = IntStream.range(0, count).mapToObj(i -> (List<Member>) new ArrayList<Member>()).toList();
        List<Integer> places = new ArrayList<>(IntStream.range(0, count).boxed().toList());
        for (int from = 0; from < ordered.size(); from += count) {
            if (shuffle != null) {
                Collections.shuffle(places, shuffle);
            }
            for (int i = from; i < Math.min(from + count, ordered.size()); i++) {
                groups.get(places.get(i - from)).add(ordered.get(i));
            }
            if (shuffle == null) {
                Collections.reverse(places);
            }
        }
        return groups;
    }

    private static List<List<Member>> slices(List<Member> ordered, int count) {
        List<List<Member>> groups = new ArrayList<>();
        int from = 0;
        for (int g = 0; g < count; g++) {
            int to = from + ordered.size() / count + (g < ordered.size() % count ? 1 : 0);
            groups.add(ordered.subList(from, to));
            from = to;
        }
        return groups;
    }
}
