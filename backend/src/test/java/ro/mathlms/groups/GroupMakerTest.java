package ro.mathlms.groups;

import org.junit.jupiter.api.Test;
import ro.mathlms.groups.GroupMaker.Member;
import ro.mathlms.groups.GroupMaker.Mode;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import java.util.stream.IntStream;

import static org.assertj.core.api.Assertions.assertThat;

class GroupMakerTest {

    /** Student n has the level 100 - n; the last {@code unknown} ones have none. */
    private static List<Member> pupils(int n, int unknown) {
        return new ArrayList<>(IntStream.rangeClosed(1, n)
                .mapToObj(i -> new Member((long) i, "Elev " + i, i > n - unknown ? null : 100.0 - i)).toList());
    }

    private static List<List<Long>> ids(List<List<Member>> groups) {
        return groups.stream().map(g -> g.stream().map(Member::studentId).toList()).toList();
    }

    @Test
    void everyStudentIsInOneGroupAndTheSizesDifferByAtMostOne() {
        for (int n = 1; n <= 33; n++) {
            for (int size = 2; size <= 10; size++) {
                for (Mode mode : Mode.values()) {
                    for (Random shuffle : new Random[]{null, new Random(n)}) {
                        List<List<Long>> groups = ids(GroupMaker.make(pupils(n, n / 3), size, mode, shuffle));
                        assertThat(groups.stream().flatMap(List::stream).toList()).as("%s n=%s size=%s", mode, n, size)
                                .containsExactlyInAnyOrderElementsOf(IntStream.rangeClosed(1, n).mapToObj(i -> (long) i).toList());
                        int most = groups.stream().mapToInt(List::size).max().orElseThrow();
                        assertThat(most).isLessThanOrEqualTo(size);
                        assertThat(most - groups.stream().mapToInt(List::size).min().orElseThrow()).isLessThanOrEqualTo(1);
                    }
                }
            }
        }
        assertThat(GroupMaker.make(List.of(), 4, Mode.MIXED, null)).isEmpty();
    }

    @Test
    void mixedGoesBackAndForthThroughTheLevels() {
        List<Member> pupils = pupils(8, 0);
        java.util.Collections.shuffle(pupils, new Random(1)); // whatever order the class comes in
        assertThat(ids(GroupMaker.make(pupils, 3, Mode.MIXED, null)))
                .containsExactly(List.of(1L, 6L, 7L), List.of(2L, 5L, 8L), List.of(3L, 4L));
    }

    @Test
    void levelKeepsNeighboursTogetherWithThoseWithoutDataLast() {
        List<Member> pupils = pupils(7, 2);
        java.util.Collections.reverse(pupils);
        List<List<Long>> groups = ids(GroupMaker.make(pupils, 3, Mode.LEVEL, null));
        assertThat(groups.get(0)).containsExactly(1L, 2L, 3L);
        assertThat(groups.get(1)).containsExactly(4L, 5L);
        assertThat(groups.get(2)).containsExactlyInAnyOrder(6L, 7L);
    }

    /** Drawn again: other groups, each still with one student from every row of the same level. */
    @Test
    void shufflingChangesTheGroupsAndKeepsThemBalanced() {
        List<List<Long>> first = ids(GroupMaker.make(pupils(20, 0), 4, Mode.MIXED, new Random(1)));
        List<List<Long>> second = ids(GroupMaker.make(pupils(20, 0), 4, Mode.MIXED, new Random(2)));
        assertThat(first).isNotEqualTo(second);
        for (List<Long> group : first) {
            assertThat(group.stream().map(id -> (id - 1) / 5).toList()).containsExactly(0L, 1L, 2L, 3L);
        }
    }
}
